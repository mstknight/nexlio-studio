import {
  spawn,
  execFile,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import readline from "node:readline";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { Engine } from "../src/studio/types.ts";

let bundledCli: string | undefined;
export function configureRuntime(cli: string) {
  bundledCli = cli;
}

export function command(engine?: Engine) {
  if (engine && engine.id !== "gemini")
    return { executable: engine.executable, args: engine.args };
  if (bundledCli && fs.existsSync(bundledCli))
    return { executable: process.execPath, args: [bundledCli] };
  const candidates = [
    path.join(
      os.homedir(),
      "node/node_modules/@google/gemini-cli/bundle/gemini.js",
    ),
    path.join(
      process.env.APPDATA || "",
      "npm/node_modules/@google/gemini-cli/bundle/gemini.js",
    ),
    "/usr/local/lib/node_modules/@google/gemini-cli/bundle/gemini.js",
    "/usr/lib/node_modules/@google/gemini-cli/bundle/gemini.js",
  ];
  const bundle = candidates.find((p) => fs.existsSync(p));
  const node =
    [
      path.join(os.homedir(), "node/node.exe"),
      "C:/Program Files/nodejs/node.exe",
    ].find((p) => fs.existsSync(p)) || "node";
  return bundle
    ? { executable: node, args: [bundle] }
    : {
        executable: process.platform === "win32" ? "gemini.cmd" : "gemini",
        args: [],
      };
}
export function childEnv() {
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: "0" };
  delete env.NODE_OPTIONS;
  delete env.VSCODE_INSPECTOR_OPTIONS;
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = "1";
  return env;
}
export function execute(
  executable: string,
  args: string[],
  cwd: string,
  timeout = 20000,
): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      executable,
      args,
      {
        cwd,
        env: childEnv(),
        windowsHide: true,
        timeout,
        maxBuffer: 12 * 1024 * 1024,
      },
      (error, stdout, stderr) =>
        error
          ? reject(new Error((stderr || error.message).trim()))
          : resolve(stdout),
    ),
  );
}
export class RpcClient {
  child: ChildProcessWithoutNullStreams;
  readonly exited: Promise<void>;
  private finishExit: () => void = () => {};
  private seq = 0;
  private pending = new Map<
    number,
    {
      resolve: (v: any) => void;
      reject: (e: Error) => void;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  private ended = false;
  onRequest: (
    method: string,
    params: any,
    id: number | string,
  ) => Promise<any> = async () => {
    throw new Error("Unsupported client request");
  };
  onNotification: (method: string, params: any) => void = () => {};
  onClose: (code: number | null) => void = () => {};
  onLog: (text: string) => void = () => {};
  constructor(executable: string, args: string[], cwd: string) {
    this.exited = new Promise((resolve) => {
      this.finishExit = resolve;
    });
    this.child = spawn(executable, args, {
      cwd,
      env: childEnv(),
      stdio: "pipe",
      windowsHide: true,
      shell: false,
    });
    readline
      .createInterface({ input: this.child.stdout, crlfDelay: Infinity })
      .on("line", (line) => {
        let msg: any;
        try {
          msg = JSON.parse(line);
        } catch {
          if (line.trim()) this.onLog(line);
          return;
        }
        if (msg.method) {
          if (msg.id !== undefined)
            this.onRequest(msg.method, msg.params, msg.id)
              .then((result) =>
                this.send({ jsonrpc: "2.0", id: msg.id, result }),
              )
              .catch((error) =>
                this.send({
                  jsonrpc: "2.0",
                  id: msg.id,
                  error: { code: -32603, message: error.message },
                }),
              );
          else this.onNotification(msg.method, msg.params);
        } else {
          const task = this.pending.get(msg.id);
          if (task) {
            clearTimeout(task.timer);
            this.pending.delete(msg.id);
            if (msg.error)
              task.reject(
                new Error(msg.error.message || JSON.stringify(msg.error)),
              );
            else task.resolve(msg.result);
          }
        }
      });
    this.child.stderr.on("data", (data) => this.onLog(data.toString()));
    this.child.on("error", (error) => this.fail(error));
    this.child.on("close", (code) => {
      this.ended = true;
      this.finishExit();
      this.fail(new Error(`Agent 进程退出 (${code ?? "signal"})`));
      this.onClose(code);
    });
    this.child.stdin.on("error", (error) => this.fail(error));
  }
  private fail(error: Error) {
    for (const task of this.pending.values()) {
      clearTimeout(task.timer);
      task.reject(error);
    }
    this.pending.clear();
  }
  private send(message: unknown) {
    if (!this.ended && this.child.stdin.writable)
      this.child.stdin.write(JSON.stringify(message) + "\n");
  }
  request(method: string, params: unknown, timeout = 60000): Promise<any> {
    if (this.ended) return Promise.reject(new Error("Agent 已断开连接"));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = timeout
        ? setTimeout(() => {
            this.pending.delete(id);
            reject(new Error(`${method} 超时，请检查 CLI 认证与网络`));
          }, timeout)
        : undefined;
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }
  notify(method: string, params: unknown) {
    this.send({ jsonrpc: "2.0", method, params });
  }
  close() {
    this.ended = true;
    this.fail(new Error("运行已停止"));
    if (process.platform === "win32" && this.child.pid)
      execFile(
        "taskkill",
        ["/pid", String(this.child.pid), "/T", "/F"],
        { windowsHide: true },
        () => {},
      );
    else this.child.kill("SIGTERM");
  }
}
