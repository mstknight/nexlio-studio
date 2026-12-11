import "./register.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { GeminiSetup } from "../electron/setup.ts";
const fixture = path.resolve("tests/fixtures/acp-agent.mjs");
test("setup verifies existing credentials without claiming a missing account is connected", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-setup-"));
  const setup = new GeminiSetup(directory, () => ({
    executable: process.execPath,
    args: [fixture, "--require-auth"],
  }));
  const result = await setup.connect(false);
  assert.equal(result.installed, true);
  assert.equal(result.connected, false);
  assert.match(result.error, /Authentication required/);
});
test("setup uses advertised Google authentication then verifies session initialization", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-setup-"));
  const setup = new GeminiSetup(directory, () => ({
    executable: process.execPath,
    args: [fixture, "--require-auth"],
  }));
  const result = await setup.connect(true);
  assert.equal(result.connected, true);
  assert.equal(result.version, "1.0");
});
test("pending login can be cancelled and the connection can be retried", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-setup-"));
  const setup = new GeminiSetup(directory, () => ({
    executable: process.execPath,
    args: [fixture, "--require-auth", "--wait-auth"],
  }));
  const pending = setup.connect(true);
  setTimeout(() => setup.cancel(), 250);
  const result = await pending;
  assert.equal(result.connected, false);
  assert.match(result.error, /取消/);
  const retry = await setup.connect(false);
  assert.equal(retry.connected, false);
  assert.match(retry.error, /Authentication required/);
});
