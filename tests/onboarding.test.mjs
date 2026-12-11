import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
test(
  "new users get onboarding and bundled CLI runs without a system Node installation",
  { timeout: 90000 },
  async () => {
    const data = await fs.mkdtemp(path.join(os.tmpdir(), "nexlio-new-user-"));
    const env = { ...process.env, NEXLIO_TEST_DATA: data };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    delete env.VSCODE_INSPECTOR_OPTIONS;
    const packaged = !!process.env.NEXLIO_PACKAGED;
    const app = await electron.launch({
      ...(packaged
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
    try {
      const page = await app.firstWindow();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page
        .getByRole("dialog", { name: "连接 Gemini CLI" })
        .waitFor({ timeout: 30000 });
      await page
        .getByRole("button", { name: "使用 Google 登录", exact: true })
        .waitFor();
      await fs.mkdir("artifacts", { recursive: true });
      const screenshot = await app.evaluate(async ({ BrowserWindow }) =>
        (
          await BrowserWindow.getAllWindows()[0].webContents.capturePage(
            undefined,
            { stayHidden: true },
          )
        )
          .toPNG()
          .toString("base64"),
      );
      await fs.writeFile(
        "artifacts/first-run.png",
        Buffer.from(screenshot, "base64"),
      );
      const location = await app.evaluate(({ app }) => ({
        executable: process.execPath,
        bundle: app.isPackaged
          ? process.resourcesPath +
            "/gemini/node_modules/@google/gemini-cli/bundle/gemini.js"
          : app.getAppPath() +
            "/runtime/node_modules/@google/gemini-cli/bundle/gemini.js",
      }));
      const runtime = execFileSync(
        location.executable,
        [location.bundle, "--version"],
        {
          env: {
            ...process.env,
            PATH: "",
            NODE_OPTIONS: "",
            ELECTRON_RUN_AS_NODE: "1",
          },
          windowsHide: true,
          timeout: 20000,
          encoding: "utf8",
        },
      ).trim();
      assert.equal(runtime, "0.71.1");
      await page.getByTitle("稍后设置").click();
      await page.locator(".welcome").waitFor();
    } finally {
      await app.evaluate(({ app }) => app.exit(0));
      await app.close().catch(() => {});
    }
  },
);
