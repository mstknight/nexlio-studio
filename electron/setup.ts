import fs from "node:fs/promises";
import { command, RpcClient } from "./rpc.ts";

export interface SetupResult {
  installed: boolean;
  connected: boolean;
  version: string;
  error?: string;
}
export class GeminiSetup {
  private rpc?: RpcClient;
  private busy = false;
  private cancelled = false;
  private directory: string;
  private resolveCommand: typeof command;
  constructor(directory: string, resolveCommand: typeof command = command) {
    this.directory = directory;
    this.resolveCommand = resolveCommand;
  }
  async connect(login = false): Promise<SetupResult> {
    if (this.busy) throw new Error("连接检查正在进行中");
    this.busy = true;
    this.cancelled = false;
    let version = "";
    try {
      await fs.mkdir(this.directory, { recursive: true });
      if (this.cancelled) throw new Error("已取消");
      const cmd = this.resolveCommand();
      const rpc = new RpcClient(
        cmd.executable,
        [...cmd.args, "--acp"],
        this.directory,
      );
      this.rpc = rpc;
      const init = await rpc.request(
        "initialize",
        {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: { name: "nexlio-studio", version: "0.3.0" },
        },
        30000,
      );
      version = init.agentInfo?.version || "";
      if (login) {
        const method = init.authMethods?.find(
          (method: { name: string; id: string }) =>
            /google/i.test(method.name) &&
            !/key|gateway|vertex/i.test(method.name),
        );
        if (!method)
          throw new Error(
            "当前 CLI 没有提供 Google 登录，请在官方 CLI 中完成认证",
          );
        await rpc.request("authenticate", { methodId: method.id }, 300000);
      }
      if (this.cancelled) throw new Error("已取消");
      // Create a session to verify the CLI can initialize with this user's credentials.
      // No prompt is sent and no model task is executed.
      await rpc.request(
        "session/new",
        { cwd: this.directory, mcpServers: [] },
        60000,
      );
      return { installed: true, connected: true, version };
    } catch (error) {
      const message = this.cancelled
        ? "已取消登录或连接检查，可随时重试"
        : (error as Error).message;
      return {
        installed: !!version,
        connected: false,
        version,
        error: message
          .replace(/(Bearer\s+)[\w.-]+/gi, "$1[redacted]")
          .replace(/AIza[\w-]{20,}/g, "[redacted]"),
      };
    } finally {
      const rpc = this.rpc;
      this.rpc = undefined;
      rpc?.close();
      if (rpc) await rpc.exited;
      this.busy = false;
    }
  }
  cancel() {
    this.cancelled = true;
    this.rpc?.close();
  }
}
