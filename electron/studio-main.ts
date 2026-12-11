import { app, BrowserWindow, ipcMain, dialog, Notification } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import { watch, type FSWatcher } from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import * as pty from "node-pty";
import { command, execute, RpcClient, configureRuntime } from "./rpc.ts";
import { GeminiSetup } from "./setup.ts";
import {
  scoped,
  listFiles,
  searchFiles,
  readText,
  writeText,
  gitState,
  gitDiff,
  Checkpoints,
} from "./workspace.ts";
import type {
  Attachment,
  Environment,
  RunEvent,
  Session,
  Settings,
} from "../src/studio/types.ts";

// Keep the original data directory across source and packaged launches.
app.setPath(
  "userData",
  process.env.NEXLIO_TEST_DATA ||
    path.join(app.getPath("appData"), "agent-gui"),
);
const directory = path.dirname(fileURLToPath(import.meta.url));
configureRuntime(
  app.isPackaged
    ? path.join(
        process.resourcesPath,
        "gemini/node_modules/@google/gemini-cli/bundle/gemini.js",
      )
    : path.join(
        directory,
        "../runtime/node_modules/@google/gemini-cli/bundle/gemini.js",
      ),
);
const storage = path.join(app.getPath("userData"), "storage");
const setup = new GeminiSetup(path.join(app.getPath("userData"), "setup"));
ipcMain.handle("studio:setup-connect", (_event, login: boolean) =>
  setup.connect(login === true),
);
ipcMain.handle("studio:setup-cancel", () => setup.cancel());
const checkpoints = new Checkpoints(path.join(storage, "checkpoints"));
const roots = new Set<string>();
const writes = new Map<string, Promise<void>>();
let win: BrowserWindow | null = null;
let settings: Partial<Settings> = {};
const connections = new Map<
  string,
  {
    rpc: RpcClient;
    agentId: string;
    signature: string;
    capabilities: any;
    replaying: boolean;
  }
>();
const running = new Map<
  string,
  { runId: string; cwd: string; cancelled: boolean }
>();
const approvals = new Map<
  string,
  {
    sessionId: string;
    runId: string;
    options: Set<string>;
    resolve: (value: any) => void;
  }
>();
const watchers = new Map<string, FSWatcher>();
const terminals = new Map<
  string,
  { process: pty.IPty; history: string; root: string }
>();

async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(path.join(storage, name), "utf8"));
  } catch {
    return fallback;
  }
}
async function writeJson(name: string, data: unknown) {
  const serialized = JSON.stringify(data, null, 2);
  const previous = writes.get(name) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(storage, { recursive: true });
      const temp = path.join(storage, `${name}.${crypto.randomUUID()}.tmp`);
      await fs.writeFile(temp, serialized, "utf8");
      await fs.rename(temp, path.join(storage, name));
    });
  writes.set(name, next);
  await next;
}
function send(event: RunEvent) {
  if (win && !win.isDestroyed()) win.webContents.send("studio:event", event);
}
async function authorize(root: string) {
  const actual = await fs.realpath(root);
  if (!roots.has(actual)) throw new Error("请先通过文件夹选择器打开此工作区");
  return actual;
}
async function registerRoot(root: string) {
  const actual = await fs.realpath(root);
  roots.add(actual);
  if (!watchers.has(actual)) {
    try {
      let timer: ReturnType<typeof setTimeout>;
      const watcher = watch(actual, { recursive: true }, (_event, name) => {
        if (
          name &&
          /(^|[\\/])(node_modules|\.git|dist|dist-electron|\.next)([\\/]|$)/.test(
            String(name),
          )
        )
          return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (win && !win.isDestroyed())
            win.webContents.send("studio:files", actual);
        }, 450);
      });
      watcher.on("error", () => {
        watcher.close();
        watchers.delete(actual);
      });
      watchers.set(actual, watcher);
    } catch {
      /* File lists also have explicit refresh. */
    }
  }
  return actual;
}
async function environment(): Promise<Environment> {
  const cmd = command();
  const [cli, git] = await Promise.allSettled([
    execute(cmd.executable, [...cmd.args, "--version"], app.getPath("home")),
    execute("git", ["--version"], app.getPath("home")),
  ]);
  return {
    cli: cli.status === "fulfilled" ? cli.value.trim() : "",
    git: git.status === "fulfilled" ? git.value.trim() : "",
    node: process.versions.node,
    electron: process.versions.electron,
    platform: `${process.platform} ${process.arch}`,
    error: cli.status === "rejected" ? String(cli.reason.message) : undefined,
  };
}
async function loadSessions(): Promise<Session[]> {
  const saved = await readJson<Session[] | null>("studio-sessions.json", null);
  if (saved)
    return saved.map((s) => ({
      ...s,
      queue: s.queue || [],
      status: ["running", "waiting"].includes(s.status)
        ? "cancelled"
        : s.status,
      messages: s.messages.map((m) => ({
        ...m,
        tools: m.tools.map((t) =>
          ["pending", "in_progress", "awaiting_approval"].includes(t.status)
            ? { ...t, status: "cancelled" }
            : t,
        ),
      })),
    }));
  const legacy = await readJson<any[]>("sessions.json", []);
  return Promise.all(
    legacy.map(async (s) => ({
      id: s.id,
      title: s.title || "历史会话",
      cwd:
        s.workspaceDir ||
        settings.workspaceDir ||
        path.resolve(process.cwd(), ".."),
      model: s.model || "auto",
      mode: settings.approvalMode || "default",
      status: "idle" as const,
      updated: Date.parse(s.updatedAt) || Date.now(),
      created: Date.parse(s.createdAt) || Date.now(),
      queue: [],
      messages: (
        await readJson<any[]>(`sessions/${path.basename(s.id)}.json`, [])
      ).map((m) => ({
        id: m.id,
        role: m.role,
        text: m.content || "",
        time: Date.parse(m.timestamp) || Date.now(),
        tools: (m.toolCalls || []).map((t: any) => ({
          id: t.toolId,
          title: t.toolName,
          input: t.parameters,
          output: t.output,
          status:
            t.status === "success"
              ? "completed"
              : t.status === "running"
                ? "cancelled"
                : "failed",
        })),
      })),
    })),
  );
}

async function startRun(
  session: Session,
  runId: string,
  prompt: string,
  attachments: Attachment[],
) {
  const state = running.get(session.id)!;
  const emit = (type: RunEvent["type"], data: any) =>
    send({ sessionId: session.id, runId, type, data });
  let captured = false;
  let owner: RpcClient | undefined;
  let outcome: { type: "done" | "error"; data: any } = {
    type: "done",
    data: { status: "cancelled" },
  };
  try {
    const snapshot = await checkpoints.capture(session.cwd, runId);
    captured = true;
    emit("started", { checkpoint: runId, skipped: snapshot.skipped });
    if (state.cancelled) throw new Error("运行已停止");
    const engine = settings.engines?.find(
      (e) => e.id === (session.engine || "gemini"),
    );
    const signature = JSON.stringify([session.cwd, session.model, engine]);
    let connection = connections.get(session.id);
    if (
      connection &&
      (connection.signature !== signature ||
        connection.agentId !== session.agentSessionId)
    ) {
      connection.rpc.close();
      await connection.rpc.exited;
      connections.delete(session.id);
      connection = undefined;
    }
    if (!connection) {
      const cmd = command(engine);
      const args =
        engine && engine.id !== "gemini"
          ? cmd.args
          : [
              ...cmd.args,
              "--acp",
              ...(session.model !== "auto" ? ["-m", session.model] : []),
            ];
      const rpc = new RpcClient(cmd.executable, args, session.cwd);
      owner = rpc;
      connection = {
        rpc,
        agentId: "",
        signature,
        capabilities: {},
        replaying: false,
      };
      connections.set(session.id, connection);
      const current = connection;
      rpc.onLog = (text) => {
        const active = running.get(session.id);
        if (active)
          send({
            sessionId: session.id,
            runId: active.runId,
            type: "log",
            data: text.slice(0, 8000),
          });
      };
      rpc.onClose = () => {
        if (connections.get(session.id) === current)
          connections.delete(session.id);
      };
      rpc.onNotification = (method, params) => {
        const active = running.get(session.id);
        if (
          !active ||
          current.replaying ||
          active.cancelled ||
          method !== "session/update"
        )
          return;
        send({
          sessionId: session.id,
          runId: active.runId,
          type: "update",
          data: params.update,
        });
      };
      rpc.onRequest = async (method, params, requestId) => {
        const active = running.get(session.id);
        if (!active || active.cancelled) throw new Error("运行已停止");
        if (
          params.sessionId &&
          current.agentId &&
          params.sessionId !== current.agentId
        )
          throw new Error("会话不匹配");
        if (method === "session/request_permission") {
          const id = `${session.id}:${active.runId}:${requestId}`;
          return new Promise((resolve) => {
            approvals.set(id, {
              sessionId: session.id,
              runId: active.runId,
              resolve,
              options: new Set(params.options.map((o: any) => o.optionId)),
            });
            send({
              sessionId: session.id,
              runId: active.runId,
              type: "approval",
              data: {
                id,
                sessionId: session.id,
                runId: active.runId,
                title: params.toolCall?.title || "需要执行授权",
                detail: params.toolCall,
                options: params.options,
              },
            });
          });
        }
        if (method === "fs/read_text_file") {
          let text = (await readText(session.cwd, params.path)).text;
          if (params.line)
            text = text
              .split("\n")
              .slice(
                params.line - 1,
                params.limit ? params.line - 1 + params.limit : undefined,
              )
              .join("\n");
          return { content: text };
        }
        if (method === "fs/write_text_file") {
          await writeText(session.cwd, params.path, params.content);
          return {};
        }
        throw new Error(`暂不支持的客户端请求：${method}`);
      };
      const init = await rpc.request("initialize", {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true } },
        clientInfo: { name: "nexlio-studio", version: "0.2.0" },
      });
      current.capabilities = init.agentCapabilities || {};
      if (state.cancelled) throw new Error("运行已停止");
      if (session.agentSessionId) {
        if (!current.capabilities.loadSession)
          throw new Error("此 Agent 不支持恢复会话，请分叉为新会话继续");
        current.replaying = true;
        try {
          const loaded = await rpc.request("session/load", {
            sessionId: session.agentSessionId,
            cwd: session.cwd,
            mcpServers: [],
          });
          current.agentId = session.agentSessionId;
          emit("update", {
            sessionUpdate: "nexlio_session",
            agentSessionId: current.agentId,
            ...loaded,
          });
        } finally {
          current.replaying = false;
        }
      } else {
        const created = await rpc.request("session/new", {
          cwd: session.cwd,
          mcpServers: [],
        });
        current.agentId = created.sessionId;
        emit("update", {
          sessionUpdate: "nexlio_session",
          agentSessionId: current.agentId,
          ...created,
        });
      }
    }
    owner = connection.rpc;
    if (state.cancelled) throw new Error("运行已停止");
    await connection.rpc.request("session/set_mode", {
      sessionId: connection.agentId,
      modeId: session.mode,
    });
    const content: any[] = [{ type: "text", text: prompt }];
    for (const attachment of attachments) {
      if (attachment.data && attachment.mimeType?.startsWith("image/")) {
        if (!connection.capabilities.promptCapabilities?.image)
          throw new Error("当前 Agent 不支持图片，请移除图片附件后重试");
        content.push({
          type: "image",
          data: attachment.data,
          mimeType: attachment.mimeType,
        });
      } else if (attachment.text !== undefined)
        content.push({
          type: "text",
          text: `\n文件：${attachment.name}\n${attachment.text}`,
        });
    }
    const result = await connection.rpc.request(
      "session/prompt",
      { sessionId: connection.agentId, prompt: content },
      0,
    );
    outcome = {
      type: "done",
      data: {
        status:
          state.cancelled || result.stopReason === "cancelled"
            ? "cancelled"
            : result.stopReason === "refusal"
              ? "error"
              : "done",
        ...result,
      },
    };
  } catch (error) {
    outcome = {
      type: state.cancelled ? "done" : "error",
      data: state.cancelled
        ? { status: "cancelled" }
        : { message: (error as Error).message },
    };
    const connection = connections.get(session.id);
    connection?.rpc.close();
    connections.delete(session.id);
  } finally {
    if (owner && (state.cancelled || outcome.type === "error"))
      await owner.exited;
    if (captured) {
      try {
        await checkpoints.finish(session.cwd, runId);
      } catch (error) {
        emit("log", `检查点完成失败：${(error as Error).message}`);
      }
    }
    for (const [id, approval] of approvals)
      if (approval.sessionId === session.id && approval.runId === runId) {
        approval.resolve({ outcome: { outcome: "cancelled" } });
        approvals.delete(id);
      }
    if (running.get(session.id) === state) running.delete(session.id);
    emit(outcome.type, outcome.data);
    emit("update", { sessionUpdate: "nexlio_checkpoint_ready" });
  }
}

ipcMain.handle("studio:bootstrap", async () => {
  settings = await readJson("settings.json", {});
  const sessions = await loadSessions();
  const root = settings.workspaceDir || app.getPath("documents");
  await registerRoot(root).catch(() => registerRoot(app.getPath("home")));
  for (const session of sessions)
    await registerRoot(session.cwd).catch(() => {});
  return {
    settings: {
      ...settings,
      workspaceDir: roots.has(root) ? root : [...roots][0],
    },
    sessions,
    environment: await environment(),
  };
});
ipcMain.handle("studio:settings", async (_event, patch: Partial<Settings>) => {
  if (patch.workspaceDir) await authorize(patch.workspaceDir);
  settings = { ...settings, ...patch };
  await writeJson("settings.json", settings);
});
ipcMain.handle("studio:sessions", async (_event, sessions: Session[]) => {
  // Persist metadata even when a historical workspace has been moved or deleted.
  // File and execution APIs independently validate the selected workspace.
  await writeJson("studio-sessions.json", sessions);
});
ipcMain.handle("studio:directory", async () => {
  const result = await dialog.showOpenDialog(win!, {
    properties: ["openDirectory"],
    title: "打开工作区",
  });
  return result.canceled ? null : registerRoot(result.filePaths[0]);
});
ipcMain.handle("studio:list", async (_e, root: string, dir?: string) =>
  listFiles(await authorize(root), dir),
);
ipcMain.handle("studio:search", async (_e, root: string, query: string) =>
  searchFiles(await authorize(root), query),
);
ipcMain.handle("studio:read", async (_e, root: string, file: string) =>
  readText(await authorize(root), file),
);
ipcMain.handle(
  "studio:write",
  async (_e, root: string, file: string, text: string, version: string) =>
    writeText(await authorize(root), file, text, version),
);
ipcMain.handle(
  "studio:run",
  async (
    _e,
    session: Session,
    runId: string,
    prompt: string,
    attachments: Attachment[],
  ) => {
    session.cwd = await authorize(session.cwd);
    if (!/^[a-zA-Z0-9_-]+$/.test(runId)) throw new Error("无效运行 ID");
    if (running.has(session.id)) throw new Error("此会话已在执行");
    if ([...running.values()].some((r) => r.cwd === session.cwd))
      throw new Error("此工作区已有任务执行中，请排队或创建独立工作树");
    running.set(session.id, { runId, cwd: session.cwd, cancelled: false });
    void startRun(session, runId, prompt, attachments);
  },
);
ipcMain.handle(
  "studio:cancel",
  async (_e, sessionId: string, runId: string) => {
    const active = running.get(sessionId);
    if (!active || active.runId !== runId) return;
    active.cancelled = true;
    const conn = connections.get(sessionId);
    if (conn?.agentId)
      conn.rpc.notify("session/cancel", { sessionId: conn.agentId });
    // Terminate the owning process tree so shell children cannot keep changing files.
    conn?.rpc.close();
    connections.delete(sessionId);
  },
);
ipcMain.handle("studio:approve", (_e, id: string, optionId: string) => {
  const approval = approvals.get(id);
  if (!approval) throw new Error("审批已结束");
  if (!approval.options.has(optionId)) throw new Error("无效审批选项");
  approval.resolve({ outcome: { outcome: "selected", optionId } });
  approvals.delete(id);
});
ipcMain.handle("studio:git", async (_e, root: string) =>
  gitState(await authorize(root)),
);
ipcMain.handle("studio:diff", async (_e, root: string, file: string) =>
  gitDiff(await authorize(root), file),
);
ipcMain.handle(
  "studio:git-action",
  async (_e, root: string, action: string, value: string) => {
    root = await authorize(root);
    if ([...running.values()].some((r) => r.cwd === root))
      throw new Error("请等待工作区任务结束后操作 Git");
    if (action === "commit") {
      if (!value.trim()) throw new Error("请输入提交说明");
      return execute("git", ["commit", "-m", value], root);
    }
    if (action === "branch")
      return execute("git", ["switch", "-c", value], root);
    const target = await scoped(root, value);
    const file = path.relative(root, target);
    if (action === "stage") return execute("git", ["add", "--", file], root);
    if (action === "unstage")
      return execute("git", ["restore", "--staged", "--", file], root);
    if (action === "revert") {
      const choice = await dialog.showMessageBox(win!, {
        type: "warning",
        message: `撤销 ${file} 的工作区修改？`,
        detail: "恢复为 Git 索引中的版本。此操作会丢弃该文件尚未暂存的修改。",
        buttons: ["保留修改", "撤销修改"],
        defaultId: 0,
        cancelId: 0,
      });
      if (choice.response !== 1) return "已取消";
      return execute("git", ["restore", "--worktree", "--", file], root);
    }
    throw new Error("不支持的 Git 操作");
  },
);
ipcMain.handle("studio:worktree", async (_e, root: string, name: string) => {
  root = await authorize(root);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(name))
    throw new Error("工作树名称只允许字母、数字、下划线和短横线");
  const target = path.join(storage, "worktrees", crypto.randomUUID(), name);
  await execute(
    "git",
    ["worktree", "add", "-b", `nexlio/${name}`, target, "HEAD"],
    root,
  );
  return registerRoot(target);
});
ipcMain.handle("studio:checkpoint-diff", async (_e, root: string, id: string) =>
  checkpoints.changes(await authorize(root), id),
);
ipcMain.handle(
  "studio:checkpoint-file",
  async (_e, root: string, id: string, file: string) =>
    checkpoints.diff(await authorize(root), id, file),
);
ipcMain.handle("studio:restore", async (_e, root: string, id: string) => {
  root = await authorize(root);
  if ([...running.values()].some((r) => r.cwd === root))
    throw new Error("请先停止工作区内的任务");
  const count = (await checkpoints.changes(root, id)).length;
  const choice = await dialog.showMessageBox(win!, {
    type: "warning",
    message: `恢复此轮执行前的 ${count} 个文件变更？`,
    detail:
      "仅恢复此轮记录的文本文件变更。若检测到后续修改，将拒绝恢复以保留新内容。",
    buttons: ["取消", "恢复检查点"],
    defaultId: 0,
    cancelId: 0,
  });
  return choice.response === 1 ? checkpoints.restore(root, id) : false;
});
ipcMain.handle("studio:export", async (_e, session: Session) => {
  const result = await dialog.showSaveDialog(win!, {
    defaultPath: `${session.title.replace(/[<>:"/\\|?*]/g, "_")}.md`,
    filters: [{ name: "Markdown", extensions: ["md"] }],
  });
  if (result.canceled || !result.filePath) return false;
  await fs.writeFile(
    result.filePath,
    `# ${session.title}\n\n工作区：${session.cwd}\n\n` +
      session.messages
        .map(
          (m) =>
            `## ${m.role === "user" ? "你" : m.role === "assistant" ? "助手" : "系统"}\n\n${m.text}\n\n${m.tools.map((t) => `### ${t.title} · ${t.status}\n\n\`\`\`json\n${JSON.stringify({ input: t.input, output: t.output, content: t.content }, null, 2)}\n\`\`\`\n`).join("\n")}`,
        )
        .join("\n"),
  );
  return true;
});
ipcMain.handle("studio:configuration", async (_e, root: string) => {
  root = await authorize(root);
  const read = async (file: string, fallback: string) => {
    try {
      return (await readText(root, file)).text;
    } catch {
      return fallback;
    }
  };
  const skills: { name: string; path: string }[] = [];
  for (const dir of [
    path.join(root, ".gemini/skills"),
    path.join(os.homedir(), ".gemini/skills"),
  ]) {
    try {
      for (const item of await fs.readdir(dir, { withFileTypes: true }))
        if (item.isDirectory())
          skills.push({
            name: item.name,
            path: path.join(dir, item.name, "SKILL.md"),
          });
    } catch {
      /* no skills */
    }
  }
  return {
    settings: await read(path.join(root, ".gemini/settings.json"), "{}"),
    rules: await read(path.join(root, "GEMINI.md"), ""),
    skills,
  };
});
ipcMain.handle(
  "studio:save-configuration",
  async (_e, root: string, config: string, rules: string) => {
    root = await authorize(root);
    if ([...running.values()].some((r) => r.cwd === root))
      throw new Error("请等待任务结束后修改工具配置");
    const parsed = JSON.parse(config);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
      throw new Error("配置必须是 JSON 对象");
    const dir = await scoped(root, ".gemini");
    await fs.mkdir(dir, { recursive: true });
    await writeText(root, ".gemini/settings.json", config);
    await writeText(root, "GEMINI.md", rules);
    for (const [id, conn] of connections) {
      if (JSON.parse(conn.signature)[0] === root) {
        conn.rpc.close();
        connections.delete(id);
      }
    }
  },
);
ipcMain.handle("studio:models", async (_e, root: string) => {
  root = await authorize(root);
  const cmd = command();
  const output = await execute(
    cmd.executable,
    [...cmd.args, "--list-models"],
    root,
    30000,
  );
  return [...new Set(output.match(/gemini-[a-zA-Z0-9._-]+/g) || [])];
});
ipcMain.handle("studio:terminal-open", async (_e, root: string) => {
  root = await authorize(root);
  const existing = [...terminals.entries()].find(
    ([, term]) => term.root === root,
  );
  if (existing) return { id: existing[0], history: existing[1].history };
  const id = crypto.randomUUID();
  const shell =
    process.platform === "win32"
      ? "powershell.exe"
      : process.env.SHELL || "bash";
  const term = {
    process: pty.spawn(shell, [], {
      name: "xterm-256color",
      cwd: root,
      cols: 100,
      rows: 24,
      env: process.env as Record<string, string>,
    }),
    history: "",
    root,
  };
  terminals.set(id, term);
  term.process.onData((data) => {
    term.history = (term.history + data).slice(-200000);
    if (win && !win.isDestroyed())
      win.webContents.send("studio:terminal-data", { id, data });
  });
  term.process.onExit(({ exitCode }) => {
    if (win && !win.isDestroyed())
      win.webContents.send("studio:terminal-data", {
        id,
        data: `\r\n[进程退出 ${exitCode}]\r\n`,
      });
    terminals.delete(id);
  });
  return { id, history: term.history };
});
ipcMain.on("studio:terminal-write", (_e, id: string, data: string) =>
  terminals.get(id)?.process.write(data),
);
ipcMain.on(
  "studio:terminal-resize",
  (_e, id: string, cols: number, rows: number) => {
    if (cols > 0 && rows > 0 && cols < 1000 && rows < 1000)
      try {
        terminals.get(id)?.process.resize(cols, rows);
      } catch {
        /* process exited */
      }
  },
);
ipcMain.handle("studio:terminal-close", (_e, id: string) => {
  terminals.get(id)?.process.kill();
  terminals.delete(id);
});
ipcMain.handle("studio:notify", (_e, title: string, body: string) => {
  if (settings.notify && Notification.isSupported())
    new Notification({ title, body }).show();
});

app.whenReady().then(() => {
  win = new BrowserWindow({
    show: !process.env.NEXLIO_TEST_DATA,
    width: 1440,
    height: 960,
    minWidth: 840,
    minHeight: 640,
    title: "Nexlio Studio",
    backgroundColor: "#101219",
    webPreferences: {
      preload: path.join(directory, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    const dev = process.env.VITE_DEV_SERVER_URL;
    if (!(dev && url.startsWith(dev)) && !url.startsWith("file:"))
      event.preventDefault();
  });
  if (process.env.VITE_DEV_SERVER_URL)
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else void win.loadFile(path.join(directory, "../dist/index.html"));
});
app.on("before-quit", () => {
  setup.cancel();
  for (const c of connections.values()) c.rpc.close();
  for (const t of terminals.values()) t.process.kill();
  for (const watcher of watchers.values()) watcher.close();
});
app.on("window-all-closed", () => app.quit());
