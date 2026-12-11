import { test } from "node:test";
import assert from "node:assert/strict";
import { _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

test(
  "desktop: real IPC, approvals, file editing, checkpoints, restore, themes and terminal",
  { timeout: 120000 },
  async () => {
    const data = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-desktop-"));
    const root = path.join(data, "workspace");
    await fs.mkdir(root);
    await fs.mkdir(path.join(data, "storage"));
    await fs.writeFile(path.join(root, "project.txt"), "Original project\n");
    await fs.mkdir(path.join(root, "src"));
    await fs.writeFile(
      path.join(root, "src/index.ts"),
      "export const value = 1;\n",
    );
    for (const args of [
      ["init"],
      ["config", "user.name", "Nexlio Test"],
      ["config", "user.email", "test@example.invalid"],
      ["add", "."],
      ["commit", "-m", "initial"],
    ])
      execFileSync("git", args, {
        cwd: root,
        windowsHide: true,
        stdio: "pipe",
      });
    const settings = {
      workspaceDir: root,
      notify: false,
      engine: "fixture",
      engines: [
        { id: "gemini", name: "Gemini CLI", executable: "", args: [] },
        {
          id: "fixture",
          name: "ACP Test",
          executable: process.execPath,
          args: [path.resolve("tests/fixtures/acp-agent.mjs")],
        },
      ],
    };
    await fs.writeFile(
      path.join(data, "storage/settings.json"),
      JSON.stringify(settings),
    );
    const env = { ...process.env, NEXLIO_TEST_DATA: data };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    delete env.VSCODE_INSPECTOR_OPTIONS;
    const app = await electron.launch({
      ...(process.env.NEXLIO_PACKAGED
        ? {
            executablePath: path.resolve(
              "release/win-unpacked/Nexlio Studio.exe",
            ),
            args: [],
          }
        : { args: ["."] }),
      env,
      timeout: 30000,
    });
    const errors = [];
    try {
      const page = await app.firstWindow();
      const screenshot = async ({ path: destination }) => {
        const data = await app.evaluate(async ({ BrowserWindow }) =>
          (await BrowserWindow.getAllWindows()[0].webContents.capturePage())
            .toPNG()
            .toString("base64"),
        );
        await fs.writeFile(destination, Buffer.from(data, "base64"));
      };
      page.setDefaultTimeout(10000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.waitForSelector(".welcome");
      await page.waitForFunction(() => !!window.studio);
      await page.waitForFunction(
        () =>
          document.querySelector(".workspace-button strong")?.textContent ===
          "workspace",
      );
      assert.equal(
        await page.evaluate(() => typeof window.ipcRenderer),
        "undefined",
      );
      await fs.mkdir("artifacts", { recursive: true });
      await screenshot({
        path: "artifacts/workspace-dark.png",
        animations: "disabled",
        timeout: 10000,
      });
      await page.locator(".new-chat").click();
      await page.getByLabel("给 Agent 的指令").fill("EDIT_TEST");
      await page.getByRole("button", { name: "发送消息", exact: true }).click();
      await page.locator(".approval-card").waitFor();
      assert.equal(
        await fs.readFile(path.join(root, "project.txt"), "utf8"),
        "Original project\n",
      );
      await screenshot({
        path: "artifacts/approval-dark.png",
        animations: "disabled",
      });
      await page
        .getByRole("button", { name: "Allow once", exact: true })
        .click();
      await page.waitForFunction(() =>
        document
          .querySelector(".conversation-heading>span")
          ?.textContent.includes("准备就绪"),
      );
      assert.equal(
        await fs.readFile(path.join(root, "project.txt"), "utf8"),
        "Updated through ACP\n",
      );
      assert.match(
        await page.locator(".message-column").innerText(),
        /任务已完成/,
      );
      await page.getByRole("button", { name: "本轮变更", exact: true }).click();
      await page.getByLabel("代码变更").waitFor();
      await screenshot({
        path: "artifacts/review-dark.png",
        animations: "disabled",
      });
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBox = async () => ({
          response: 1,
          checkboxChecked: false,
        });
      });
      await page
        .getByRole("button", { name: "恢复本轮修改", exact: true })
        .click();
      await page.waitForFunction(() =>
        document
          .querySelector("[role=status]")
          ?.textContent.includes("检查点已恢复"),
      );
      assert.equal(
        await fs.readFile(path.join(root, "project.txt"), "utf8"),
        "Original project\n",
      );
      const copied = page.locator("[data-copy-code]").first();
      await copied.click();
      assert.match(
        await page.evaluate(() => navigator.clipboard.readText()),
        /verified/,
      );
      await page.getByLabel("关闭工作面板").click();
      await page.locator(".sidebar-tabs button").nth(1).click();
      await page.locator(".file-row").filter({ hasText: "src" }).click();
      await page.locator(".file-row").filter({ hasText: "index.ts" }).click();
      const editor = page.getByLabel("文件编辑器");
      await editor.fill("export const value = 2;\n");
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector(".editor-status")
          ?.textContent.includes("已保存"),
      );
      assert.equal(
        await fs.readFile(path.join(root, "src/index.ts"), "utf8"),
        "export const value = 2;\n",
      );
      await page.getByLabel("关闭工作面板").click();
      await page.keyboard.press("Control+,");
      await page.getByRole("dialog", { name: "工作台设置" }).waitFor();
      await screenshot({
        path: "artifacts/settings-dark.png",
        animations: "disabled",
      });
      await page.getByRole("button", { name: "浅色", exact: true }).click();
      assert.equal(
        await page.evaluate(() => document.documentElement.dataset.theme),
        "light",
      );
      await page.getByRole("button", { name: "完成", exact: true }).click();
      await screenshot({
        path: "artifacts/workspace-light.png",
        animations: "disabled",
      });
      await page.keyboard.press("Control+k");
      await page.getByLabel("搜索命令、会话和文件").fill("index.ts");
      await page
        .locator(".palette-results>button")
        .filter({ hasText: "index.ts" })
        .waitFor();
      await page.keyboard.press("Enter");
      await editor.waitFor();
      await page.getByLabel("关闭工作面板").click();
      await page.keyboard.press("Control+j");
      await page.locator(".xterm").waitFor();
      const terminal = await page.evaluate(
        async (root) => window.studio.terminalOpen(root),
        root,
      );
      await page.evaluate(
        ({ id }) =>
          window.studio.terminalWrite(id, "echo NEXLIO_TERMINAL_OK\r"),
        terminal,
      );
      await page.waitForFunction(
        async (root) =>
          (await window.studio.terminalOpen(root)).history.includes(
            "NEXLIO_TERMINAL_OK",
          ),
        root,
      );
      await page.getByLabel("关闭终端面板").click();
      await page.locator(".new-chat").click();
      await page.getByLabel("给 Agent 的指令").fill("EDIT_TEST");
      await page.getByRole("button", { name: "发送消息", exact: true }).click();
      await page.getByRole("button", { name: "Reject", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector(".conversation-heading>span")
          ?.textContent.includes("准备就绪"),
      );
      assert.equal(
        await fs.readFile(path.join(root, "project.txt"), "utf8"),
        "Original project\n",
      );
      await page.getByLabel("给 Agent 的指令").fill("WAIT_TEST");
      await page.getByRole("button", { name: "发送消息", exact: true }).click();
      await page.getByTitle("停止当前任务").click();
      await page.waitForFunction(() =>
        document
          .querySelector(".conversation-heading>span")
          ?.textContent.includes("已停止"),
      );
      await page.getByLabel("给 Agent 的指令").fill("after cancellation");
      await page.getByRole("button", { name: "发送消息", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector(".conversation-heading>span")
          ?.textContent.includes("准备就绪"),
      );
      const text = await page.locator(".message-column").innerText();
      assert.match(text, /任务已完成/);
      await page.getByLabel("给 Agent 的指令").fill("FAIL_TEST");
      await page.getByRole("button", { name: "发送消息", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector(".conversation-heading>span")
          ?.textContent.includes("执行失败"),
      );
      assert.match(
        await page.locator(".message-column").innerText(),
        /Intentional test failure/,
      );
      const parallel = await page.evaluate(async (root) => {
        const api = window.studio;
        const cwd = await api.worktree(root, "parallel-check");
        const make = (id, dir) => ({
          id,
          title: id,
          cwd: dir,
          engine: "fixture",
          model: "auto",
          mode: "default",
          status: "idle",
          messages: [],
          queue: [],
          updated: Date.now(),
          created: Date.now(),
        });
        const outcomes = [];
        const off = api.onEvent((event) => {
          if (
            event.sessionId.startsWith("parallel-") &&
            ["done", "error"].includes(event.type)
          )
            outcomes.push(event);
        });
        await api.run(
          make("parallel-a", root),
          "parallel-run-a",
          "WAIT_TEST",
          [],
        );
        await api.run(
          make("parallel-b", cwd),
          "parallel-run-b",
          "parallel independent task",
          [],
        );
        for (
          let i = 0;
          i < 100 && !outcomes.some((e) => e.sessionId === "parallel-b");
          i++
        )
          await new Promise((resolve) => setTimeout(resolve, 50));
        await api.cancel("parallel-a", "parallel-run-a");
        for (
          let i = 0;
          i < 100 && !outcomes.some((e) => e.sessionId === "parallel-a");
          i++
        )
          await new Promise((resolve) => setTimeout(resolve, 50));
        off();
        return outcomes.map((e) => ({
          session: e.sessionId,
          status: e.data.status,
          type: e.type,
        }));
      }, root);
      assert.ok(
        parallel.some((e) => e.session === "parallel-b" && e.status === "done"),
      );
      assert.ok(
        parallel.some(
          (e) => e.session === "parallel-a" && e.status === "cancelled",
        ),
      );
      await page.keyboard.press("Control+,");
      await page.getByLabel("Language / 界面语言").selectOption("en-US");
      await page
        .getByRole("heading", { name: "Workspace settings", exact: true })
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.lang),
        "en-US",
      );
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await screenshot({
        path: "artifacts/workspace-english.png",
        animations: "disabled",
      });
      assert.deepEqual(errors, []);
      console.log("Artifacts:", path.resolve("artifacts"));
    } finally {
      await app.evaluate(({ app }) => app.exit(0));
      await app.close().catch(() => {});
    }
  },
);
