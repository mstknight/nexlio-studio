import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs/promises";
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run this script using npm run runtime:prepare");
const runtime = path.resolve("runtime");
const result = spawnSync(
  process.execPath,
  [
    npm,
    "ci",
    "--prefix",
    runtime,
    "--omit=dev",
    "--omit=optional",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
  ],
  { stdio: "inherit", windowsHide: true },
);
if (result.status !== 0) process.exit(result.status || 1);
const require = createRequire(path.join(runtime, "package.json"));
const manifest = require("@google/gemini-cli/package.json");
const expected = JSON.parse(
  await fs.readFile(path.join(runtime, "package.json"), "utf8"),
).dependencies["@google/gemini-cli"];
if (manifest.version !== expected)
  throw new Error("Bundled Gemini CLI version mismatch");
const packageDir = path.join(runtime, "node_modules/@google/gemini-cli");
await fs.access(path.join(packageDir, manifest.bin.gemini));
console.log(`Official Gemini CLI ${manifest.version} prepared for packaging.`);
