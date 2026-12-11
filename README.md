# Nexlio Studio

[下载最新版 Windows 安装包](https://github.com/mstknight/nexlio-studio/releases/latest) · [反馈问题](https://github.com/mstknight/nexlio-studio/issues)

**下载 → 使用自己的 Google 账号登录 → 选择项目，即可开始。**

![首次运行登录引导](docs/images/first-run.png)

Nexlio Studio 是独立开发的本地 Agent 编程工作台，通过官方 Gemini CLI 执行任务。支持中文/English、深色/浅色界面。

## 三步开始

1. 在 [Releases](https://github.com/mstknight/nexlio-studio/releases/latest) 下载文件名带 **Setup.exe** 的安装包，双击安装；不想安装则选择 **Portable.exe**。
2. 打开软件，点击 **使用 Google 登录**，在浏览器完成官方 Gemini CLI 授权；已经登录过的用户可以选择 **验证已有连接**。
3. 选择项目文件夹，输入你的任务。

**无需另装 Node.js、npm 或 Gemini CLI。** 发布包内置固定版本的官方 CLI，运行时复用应用自带的 Node。不要下载 Code 菜单中的 Source code ZIP，那是给开发者使用的源码。

当前支持 Windows 10/11 x64。Git 为可选依赖：聊天、文件编辑不要求 Git，Git 审查、提交、分支和独立工作树需要本机安装 Git。

每位使用者自行授权、使用自己账号的额度。项目不提供共享账号或密钥。需要能够访问 Google 登录与 Gemini 服务的网络；公司/学校账号可能需要按官方提示配置 Google Cloud 项目。[官方登录说明](https://geminicli.com/docs/get-started/authentication/)

## 功能

- 流式聊天、真实工具执行与审批、执行计划、日志、耗时和引擎上报的 Token 用量。
- 会话恢复、重命名、分叉、导出；各会话保留自己的目录与执行状态。
- 文件树、递归搜索、文本编辑、保存冲突检测；`@` 引用文件内容，支持文本及图片附件。
- 真实 Git Diff、暂存、取消暂存、撤销、提交和分支；每轮文本检查点与恢复保护。
- 消息队列、按工作区的终端、独立 Git worktree 并行任务、应用 URL 预览。
- MCP 项目配置、GEMINI.md 规则编辑、技能目录发现、自定义 ACP 引擎。
- 中英文切换、深浅主题、命令面板、通知与可调整的面板布局。

## 常用快捷键

| 快捷键 | 操作 |
| --- | --- |
| Ctrl/Cmd K 或 P | 搜索命令、会话和文件 |
| Ctrl/Cmd N | 新建会话 |
| Ctrl/Cmd J | 显示/隐藏终端 |
| Ctrl/Cmd B | 显示/隐藏侧栏 |
| Ctrl/Cmd , | 设置 |
| Ctrl/Cmd S | 保存当前文件 |
| Enter / Shift Enter | 发送 / 换行 |

## 数据与授权

Google 登录由官方 CLI 执行，登录凭据保留在使用者自己的电脑上。Nexlio 源码和发布包不包含作者的凭据、会话、API Key 或 Google 账号。

Windows 应用会话位于 `%APPDATA%/agent-gui/storage`，官方 CLI 管理其自身的认证目录。源码版与打包版共用应用数据目录。旧版会话导入时保留原文件；之前已被覆盖的旧聊天记录不能自动恢复。

发布包未签名。可使用 Releases 中的 `SHA256SUMS.txt` 校验下载文件。

## 开发与测试

开发需要 Node.js 24 和 Git：

```powershell
git clone https://github.com/mstknight/nexlio-studio.git
cd nexlio-studio
npm ci
npm run runtime:prepare
npm run dev
```

```powershell
npm run lint
npm test
npm run test:desktop
npm run build
npm start
```

`runtime:prepare` 使用独立锁文件从 npm 准备官方 `@google/gemini-cli@0.71.1`。运行时放在 `runtime/node_modules`，不提交到 Git。浏览器只提供界面预览，不执行本地 Agent 任务。

核心测试验证会话、状态路由、文件冲突、检查点与登录协议；桌面测试在临时目录使用确定性的 ACP 测试引擎，不向真实模型发送任务。首次引导测试验证没有系统 Node PATH 时内置 CLI 仍可运行。

## 构建与发布

```powershell
npm run package
npm run package:win
```

`package` 生成 `release/win-unpacked`；分发文件夹版时必须保留整个目录。`package:win` 生成安装版 Setup.exe 和免安装 Portable.exe。Windows 构建使用 node-pty 预编译组件，跳过 C++ 重编译；更换 Electron 或平台后需重新验证终端。

推送 `main` 会运行 CI。更新 package.json 与 package-lock.json、修改 `docs/RELEASE_NOTES.md` 后，推送与版本一致的标签，例如：

```powershell
git tag v0.3.0
git push origin main v0.3.0
```

GitHub Actions 会检查代码、构建 Windows 安装包、测试打包程序，并将 EXE 与 SHA256 校验文件发布到 Releases。仅使用仓库临时 `GITHUB_TOKEN`，无需在源码中填写个人 token。首次发布前需启用仓库 Actions。

## 实现边界

检查点覆盖有限大小的文本文件：单文件 2 MB、累计 100 MB；依赖、构建、Git、符号链接和二进制文件不纳入。检查点不能撤销外部服务、数据库或网络操作。

图片附件上限 5 MB，文本附件上限 1 MB。PDF、Office 等二进制文档需要转换。编辑器是轻量文本编辑器，没有完整 IDE 的语言服务与断点调试。

MCP 启用状态表示项目配置，不表示服务已经在线；OAuth、服务连接与账号权益由底层 CLI 和服务方处理。应用路径检查不是操作系统沙箱，工具命令仍由 Agent 策略与用户授权控制。

尚未实现 PR 管理、云端/SSH、定时任务、自动更新、技能商店和逐块 Git 操作。网页预览可能受站点嵌入策略限制。

## 许可

Nexlio Studio 源码采用 [MIT License](LICENSE)。官方 Gemini CLI 和其他依赖遵循各自许可，见 [第三方声明](THIRD_PARTY_NOTICES.md)。本项目不是 Google 官方产品。
