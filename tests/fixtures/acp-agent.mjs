// Deterministic ACP peer for integration tests. It never contacts an AI service.
import readline from "node:readline";
import crypto from "node:crypto";
import path from "node:path";
const sessions = new Map(),
  pending = new Map();
let seq = 100;
let signedIn = false;
const send = (msg) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
const request = (method, params) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });
const update = (sessionId, update) =>
  send({ method: "session/update", params: { sessionId, update } });
readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  const msg = JSON.parse(line);
  if (!msg.method) {
    const task = pending.get(msg.id);
    if (task) {
      pending.delete(msg.id);
      msg.error
        ? task.reject(new Error(msg.error.message))
        : task.resolve(msg.result);
    }
    return;
  }
  const p = msg.params || {};
  try {
    let result = {};
    if (msg.method === "initialize")
      result = {
        protocolVersion: 1,
        agentCapabilities: {
          loadSession: true,
          promptCapabilities: { image: true },
        },
        agentInfo: { name: "test-agent", version: "1.0" },
        authMethods: [{ id: "oauth-personal", name: "Log in with Google" }],
      };
    if (msg.method === "authenticate") {
      if (process.argv.includes("--wait-auth"))
        await new Promise((resolve) => setTimeout(resolve, 30000));
      if (p.methodId !== "oauth-personal")
        throw new Error("Wrong authentication method");
      signedIn = true;
    }
    if (msg.method === "session/new") {
      if (process.argv.includes("--require-auth") && !signedIn)
        throw new Error("Authentication required");
      const id = crypto.randomUUID();
      sessions.set(id, { cwd: p.cwd, mode: "default" });
      result = {
        sessionId: id,
        models: {
          availableModels: [{ modelId: "test-model", name: "Test Model" }],
        },
        modes: {
          currentModeId: "default",
          availableModes: [{ id: "default", name: "Confirm" }],
        },
      };
    }
    if (msg.method === "session/load") {
      sessions.set(p.sessionId, { cwd: p.cwd, mode: "default" });
      result = {};
    }
    if (msg.method === "session/set_mode") {
      sessions.get(p.sessionId).mode = p.modeId;
    }
    if (msg.method === "session/prompt") {
      const session = sessions.get(p.sessionId),
        text = p.prompt
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("\n");
      if (text.includes("FAIL_TEST"))
        throw new Error("Intentional test failure");
      if (text.includes("WAIT_TEST")) {
        await new Promise((resolve) => setTimeout(resolve, 30000));
      }
      update(p.sessionId, {
        sessionUpdate: "plan",
        entries: [
          { content: "检查工作区", status: "completed", priority: "high" },
          {
            content: "修改并验证文件",
            status: "in_progress",
            priority: "high",
          },
        ],
      });
      update(p.sessionId, {
        sessionUpdate: "agent_thought_chunk",
        content: { type: "text", text: "正在验证工作区与权限。" },
      });
      if (text.includes("EDIT_TEST")) {
        const tool = {
          toolCallId: "edit-1",
          title: "修改 project.txt",
          kind: "edit",
          status: "pending",
          rawInput: { path: path.join(session.cwd, "project.txt") },
        };
        const permission = await request("session/request_permission", {
          sessionId: p.sessionId,
          toolCall: tool,
          options: [
            { optionId: "allow", name: "Allow once", kind: "allow_once" },
            { optionId: "reject", name: "Reject", kind: "reject_once" },
          ],
        });
        if (permission.outcome.optionId === "allow") {
          update(p.sessionId, {
            sessionUpdate: "tool_call",
            ...tool,
            status: "in_progress",
          });
          await request("fs/write_text_file", {
            sessionId: p.sessionId,
            path: path.join(session.cwd, "project.txt"),
            content: "Updated through ACP\n",
          });
          update(p.sessionId, {
            sessionUpdate: "tool_call_update",
            toolCallId: "edit-1",
            status: "completed",
            rawOutput: { written: true },
            content: [
              {
                type: "content",
                content: { type: "text", text: "File updated" },
              },
            ],
          });
        } else
          update(p.sessionId, {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "Permission rejected. " },
          });
      }
      update(p.sessionId, {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: '任务已完成。\n\n```js\nconsole.log("verified");\n```',
        },
      });
      update(p.sessionId, { sessionUpdate: "usage_update", used: 123 });
      update(p.sessionId, {
        sessionUpdate: "plan",
        entries: [
          { content: "检查工作区", status: "completed" },
          { content: "修改并验证文件", status: "completed" },
        ],
      });
      result = { stopReason: "end_turn" };
    }
    if (msg.id !== undefined) send({ id: msg.id, result });
  } catch (error) {
    if (msg.id !== undefined)
      send({ id: msg.id, error: { code: -32603, message: error.message } });
  }
});
