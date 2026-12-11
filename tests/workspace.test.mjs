import "./register.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  Checkpoints,
  scoped,
  readText,
  writeText,
  gitState,
  gitDiff,
  searchFiles,
} from "../electron/workspace.ts";
import { execute } from "../electron/rpc.ts";
let parent, root, snapshots;
before(async () => {
  parent = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-workspace-"));
  root = path.join(parent, "project");
  await fs.mkdir(root);
  snapshots = new Checkpoints(path.join(parent, "snapshots"));
});
test("file access rejects traversal and symlink escapes", async () => {
  await assert.rejects(scoped(root, "../outside.txt"), /工作区/);
  const external = path.join(parent, "external");
  await fs.mkdir(external);
  await fs.symlink(
    external,
    path.join(root, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(scoped(root, "linked/secret.txt"), /符号链接/);
});
test("saving detects concurrent modifications", async () => {
  const file = path.join(root, "file.txt");
  await fs.writeFile(file, "original\n");
  const opened = await readText(root, file);
  await fs.writeFile(file, "external modification\n");
  await assert.rejects(
    writeText(root, file, "overwrite", opened.version),
    /其他操作修改/,
  );
  assert.equal(await fs.readFile(file, "utf8"), "external modification\n");
});
test("workspace directory aliases are allowed while escaping aliases remain blocked", async () => {
  const alias = path.join(parent, "project-alias");
  await fs.symlink(
    root,
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  await fs.writeFile(path.join(root, "alias.txt"), "alias contents");
  assert.equal(
    (await readText(alias, path.join(alias, "alias.txt"))).text,
    "alias contents",
  );
  assert.equal(
    (await readText(alias, path.join(root, "alias.txt"))).text,
    "alias contents",
  );
  await assert.rejects(scoped(alias, "../outside.txt"), /工作区/);
  await assert.rejects(scoped(alias, "linked/secret.txt"), /符号链接/);
});
test("checkpoints restore modified, removed and new files without touching unrelated files", async () => {
  await fs.writeFile(path.join(root, "modify.txt"), "before");
  await fs.mkdir(path.join(root, "sub"));
  await fs.writeFile(path.join(root, "sub/delete.txt"), "removed file");
  await snapshots.capture(root, "restore-test");
  await fs.writeFile(path.join(root, "modify.txt"), "after");
  await fs.rm(path.join(root, "sub"), { recursive: true });
  await fs.writeFile(path.join(root, "new.txt"), "created");
  await snapshots.finish(root, "restore-test");
  const changes = await snapshots.changes(root, "restore-test");
  assert.equal(changes.length, 3);
  await fs.writeFile(path.join(root, "unrelated.txt"), "keep me");
  await snapshots.restore(root, "restore-test");
  assert.equal(
    await fs.readFile(path.join(root, "modify.txt"), "utf8"),
    "before",
  );
  assert.equal(
    await fs.readFile(path.join(root, "sub/delete.txt"), "utf8"),
    "removed file",
  );
  await assert.rejects(fs.stat(path.join(root, "new.txt")));
  assert.equal(
    await fs.readFile(path.join(root, "unrelated.txt"), "utf8"),
    "keep me",
  );
});
test("checkpoint refuses every mutation if any file has subsequent edits", async () => {
  await fs.writeFile(path.join(root, "first.txt"), "a");
  await fs.writeFile(path.join(root, "second.txt"), "b");
  await snapshots.capture(root, "conflict-test");
  await fs.writeFile(path.join(root, "first.txt"), "a changed");
  await fs.writeFile(path.join(root, "second.txt"), "b changed");
  await snapshots.finish(root, "conflict-test");
  await fs.writeFile(path.join(root, "second.txt"), "human edit");
  await assert.rejects(snapshots.restore(root, "conflict-test"), /后续|新修改/);
  assert.equal(
    await fs.readFile(path.join(root, "first.txt"), "utf8"),
    "a changed",
  );
});
test("new files beyond the first 100 entries are included in checkpoints", async () => {
  for (let i = 0; i < 110; i++)
    await fs.writeFile(
      path.join(root, `existing-${String(i).padStart(3, "0")}.txt`),
      "x",
    );
  await snapshots.capture(root, "many-files");
  await fs.writeFile(path.join(root, "zz-created.txt"), "new");
  await snapshots.finish(root, "many-files");
  assert.ok(
    (await snapshots.changes(root, "many-files")).some(
      (c) => c.path === "zz-created.txt",
    ),
  );
});
test("git status and diff preserve spaces, filenames and trailing newlines", async () => {
  await execute("git", ["init"], root);
  await execute("git", ["config", "user.name", "Nexlio Test"], root);
  await execute("git", ["config", "user.email", "test@example.invalid"], root);
  const file = path.join(root, "space name.txt");
  await fs.writeFile(file, " original\n");
  await execute("git", ["add", "--", "space name.txt"], root);
  await execute("git", ["commit", "-m", "initial"], root);
  await fs.writeFile(file, " modified\n");
  const state = await gitState(root);
  assert.ok(state.isRepo);
  assert.ok(
    state.changes.some((c) => c.path === "space name.txt" && c.status === " M"),
  );
  const diff = await gitDiff(root, "space name.txt");
  assert.equal(diff.original, " original\n");
  assert.equal(diff.modified, " modified\n");
  assert.ok(
    (await searchFiles(root, "space name")).some(
      (f) => f.name === "space name.txt",
    ),
  );
});
after(async () => {
  if (parent?.startsWith(os.tmpdir()))
    await fs.rm(parent, { recursive: true, force: true });
});
