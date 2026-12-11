import "./register.mjs";
import { RpcClient, command } from "../electron/rpc.ts";
const cmd = command();
const rpc = new RpcClient(
  cmd.executable,
  [...cmd.args, "--acp"],
  process.cwd(),
);
try {
  const result = await rpc.request(
    "initialize",
    {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true } },
      clientInfo: { name: "nexlio-smoke", version: "0.2.0" },
    },
    25000,
  );
  console.log(
    JSON.stringify(
      {
        protocolVersion: result.protocolVersion,
        agentInfo: result.agentInfo,
        capabilities: result.agentCapabilities,
      },
      null,
      2,
    ),
  );
  if (result.protocolVersion !== 1) throw new Error("Unsupported ACP protocol");
} finally {
  rpc.close();
  await rpc.exited;
}
