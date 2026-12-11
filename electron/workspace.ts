import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { execute } from "./rpc.ts";
import type {
  Change,
  FileContent,
  FileEntry,
  GitState,
} from "../src/studio/types.ts";

const ignored = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-electron",
  "release",
  "artifacts",
  "test-results",
  "build",
  ".next",
  ".cache",
  ".venv",
  "__pycache__",
  "coverage",
  ".nexlio",
]);
export const hash = (text: string | Buffer) =>
  crypto.createHash("sha256").update(text).digest("hex");
export async function scoped(root: string, file = root) {
  const requestedBase = path.resolve(root);
  const base = await fs.realpath(requestedBase);
  const target = path.resolve(requestedBase, file);
  // Canonicalize both paths before checking containment. Windows temporary
  // folders can use 8.3 names or junction aliases; both spellings are valid.
  let actual: string;
  try {
    actual = await fs.realpath(target);
  } catch {
    let parent = path.dirname(target);
    while (true) {
      try {
        actual = path.resolve(
          await fs.realpath(parent),
          path.relative(parent, target),
        );
        break;
      } catch {
        const next = path.dirname(parent);
        if (next === parent) throw new Error("无法解析文件路径");
        parent = next;
      }
    }
  }
  const realRelative = path.relative(base, actual);
  if (
    realRelative.startsWith(".." + path.sep) ||
    realRelative === ".." ||
    path.isAbsolute(realRelative)
  )
    throw new Error("文件路径或符号链接指向当前工作区外部");
  return actual;
}
export async function listFiles(
  root: string,
  dir = root,
): Promise<FileEntry[]> {
  const target = await scoped(root, dir);
  const entries = await fs.readdir(target, { withFileTypes: true });
  return entries
    .filter((e) => !ignored.has(e.name) && !e.isSymbolicLink())
    .map((e) => ({
      name: e.name,
      path: path.join(target, e.name),
      isDirectory: e.isDirectory(),
    }))
    .sort(
      (a, b) =>
        Number(b.isDirectory) - Number(a.isDirectory) ||
        a.name.localeCompare(b.name),
    );
}
export async function readText(
  root: string,
  file: string,
): Promise<FileContent> {
  const target = await scoped(root, file);
  const stat = await fs.stat(target);
  if (stat.size > 2 * 1024 * 1024)
    throw new Error("文件超过 2 MB，请使用外部编辑器打开");
  const data = await fs.readFile(target);
  if (data.includes(0)) throw new Error("二进制文件不能在文本编辑器中打开");
  return { path: target, text: data.toString("utf8"), version: hash(data) };
}
export async function writeText(
  root: string,
  file: string,
  text: string,
  version?: string,
) {
  const target = await scoped(root, file);
  if (version !== undefined) {
    const current = await fs.readFile(target);
    if (hash(current) !== version)
      throw new Error(
        "文件已被其他操作修改，请重新打开后再保存，避免覆盖最新内容",
      );
  }
  await fs.writeFile(target, text, "utf8");
  return readText(root, target);
}
export async function searchFiles(root: string, query: string, limit = 100) {
  root = await fs.realpath(root);
  const found: FileEntry[] = [];
  let visited = 0;
  async function walk(dir: string) {
    if (found.length >= limit || visited > 15000) return;
    for (const entry of await listFiles(root, dir)) {
      if (++visited > 15000) return;
      if (entry.isDirectory) await walk(entry.path);
      else if (
        path
          .relative(root, entry.path)
          .toLowerCase()
          .includes(query.toLowerCase())
      )
        found.push(entry);
      if (found.length >= limit) return;
    }
  }
  await walk(root);
  return found;
}
export async function gitState(root: string): Promise<GitState> {
  try {
    const branch = (
      await execute("git", ["branch", "--show-current"], root)
    ).trim();
    const raw = await execute(
      "git",
      ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
      root,
    );
    const parts = raw.split("\0");
    const changes: Change[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      const status = parts[i].slice(0, 2);
      const file = parts[i].slice(3);
      changes.push({ path: file, status });
      if (status.includes("R") || status.includes("C")) i++;
    }
    return { isRepo: true, branch: branch || "HEAD", changes };
  } catch {
    return { isRepo: false, branch: "", changes: [] };
  }
}
export async function gitDiff(root: string, file: string) {
  const target = await scoped(root, file);
  root = await fs.realpath(root);
  const relative = path.relative(root, target).split(path.sep).join("/");
  let original = "",
    modified = "";
  try {
    original = await execute("git", ["show", `HEAD:${relative}`], root);
  } catch {
    /* new file */
  }
  try {
    modified = (await readText(root, target)).text;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  return { original, modified };
}

interface Snapshot {
  id: string;
  root: string;
  before: Record<string, string>;
  after?: Record<string, string | null>;
  skipped: string[];
}
export class Checkpoints {
  private directory: string;
  constructor(directory: string) {
    this.directory = directory;
  }
  private file(id: string) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("无效检查点");
    return path.join(this.directory, id + ".json");
  }
  async capture(root: string, id: string) {
    root = await fs.realpath(root);
    const before: Record<string, string> = {},
      skipped: string[] = [];
    let bytes = 0,
      count = 0;
    async function walk(dir: string) {
      for (const item of await listFiles(root, dir)) {
        if (item.isDirectory) {
          await walk(item.path);
          continue;
        }
        const relative = path.relative(root, item.path);
        const stat = await fs.stat(item.path);
        if (
          ++count > 10000 ||
          stat.size > 2 * 1024 * 1024 ||
          bytes + stat.size > 100 * 1024 * 1024
        ) {
          skipped.push(relative);
          continue;
        }
        const data = await fs.readFile(item.path);
        if (data.includes(0)) {
          skipped.push(relative);
          continue;
        }
        bytes += stat.size;
        before[relative] = data.toString("base64");
      }
    }
    await walk(root);
    const snapshot: Snapshot = {
      id,
      root: await fs.realpath(root),
      before,
      skipped,
    };
    await fs.mkdir(this.directory, { recursive: true });
    await fs.writeFile(this.file(id), JSON.stringify(snapshot));
    return { skipped: skipped.length };
  }
  private async load(root: string, id: string) {
    const snapshot = JSON.parse(
      await fs.readFile(this.file(id), "utf8"),
    ) as Snapshot;
    if ((await fs.realpath(root)) !== snapshot.root)
      throw new Error("检查点不属于当前工作区");
    return snapshot;
  }
  async finish(root: string, id: string) {
    root = await fs.realpath(root);
    const snapshot = await this.load(root, id);
    const after: Record<string, string | null> = {};
    for (const [file, original] of Object.entries(snapshot.before)) {
      try {
        const data = await fs.readFile(await scoped(root, file));
        if (data.toString("base64") !== original)
          after[file] = data.toString("base64");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          after[file] = null;
        else throw error;
      }
    }
    for (const item of await searchFiles(root, "", 15000)) {
      const relative = path.relative(root, item.path);
      if (
        !(relative in snapshot.before) &&
        !snapshot.skipped.includes(relative)
      ) {
        const stat = await fs.stat(item.path);
        if (stat.size <= 2 * 1024 * 1024) {
          const data = await fs.readFile(item.path);
          if (!data.includes(0)) after[relative] = data.toString("base64");
        }
      }
    }
    snapshot.after = after;
    await fs.writeFile(this.file(id), JSON.stringify(snapshot));
  }
  async changes(root: string, id: string): Promise<Change[]> {
    const snapshot = await this.load(root, id);
    return Object.entries(snapshot.after || {}).map(([file, content]) => ({
      path: file,
      status: content === null ? "D" : file in snapshot.before ? "M" : "A",
    }));
  }
  async diff(root: string, id: string, file: string) {
    const snapshot = await this.load(root, id);
    if (!(file in (snapshot.after || {})))
      throw new Error("文件不在此检查点的变更中");
    return {
      original: snapshot.before[file]
        ? Buffer.from(snapshot.before[file], "base64").toString("utf8")
        : "",
      modified: snapshot.after?.[file]
        ? Buffer.from(snapshot.after[file]!, "base64").toString("utf8")
        : "",
    };
  }
  async restore(root: string, id: string) {
    const snapshot = await this.load(root, id);
    if (!snapshot.after) throw new Error("任务尚未结束，不能恢复此检查点");
    // Check every file before the first mutation. Never overwrite edits made after the run.
    for (const [file, expected] of Object.entries(snapshot.after)) {
      let current: string | null = null;
      try {
        current = (await fs.readFile(await scoped(root, file))).toString(
          "base64",
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (current !== expected)
        throw new Error(
          `${file} 在任务结束后有新修改，已取消恢复以保留这些内容`,
        );
    }
    for (const file of Object.keys(snapshot.after)) {
      const target = await scoped(root, file);
      if (file in snapshot.before) {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(
          target,
          Buffer.from(snapshot.before[file], "base64"),
        );
      } else await fs.unlink(target);
    }
    return true;
  }
}
