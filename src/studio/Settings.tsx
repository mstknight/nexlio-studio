import { t } from "./i18n";
import { useEffect, useState } from "react";
import {
  X,
  SlidersHorizontal,
  PlugZap,
  Cpu,
  ShieldCheck,
  FolderOpen,
  RefreshCw,
  Save,
  Plus,
  Trash2,
  Sun,
  Moon,
  CheckCircle2,
} from "lucide-react";
import { useStudio, activeSession, modeLabels, isBusy } from "./store";
import type { Engine, Mode } from "./types";

export function Settings() {
  const state = useStudio(),
    session = activeSession(state),
    root = session?.cwd || state.settings.workspaceDir;
  const [tab, setTab] = useState("general"),
    [config, setConfig] = useState("{}"),
    [rules, setRules] = useState(""),
    [skills, setSkills] = useState<{ name: string; path: string }[]>([]),
    [loading, setLoading] = useState(false),
    [customModel, setCustomModel] = useState(""),
    [engine, setEngine] = useState({ name: "", executable: "", args: "[]" });
  useEffect(() => {
    let alive = true;
    window.studio
      ?.configuration(root)
      .then((data) => {
        if (alive) {
          setConfig(data.settings);
          setRules(data.rules);
          setSkills(data.skills);
        }
      })
      .catch(state.fail);
    return () => {
      alive = false;
    };
  }, [root, state.fail]);
  const perform = async (fn: () => Promise<void>) => {
    setLoading(true);
    try {
      await fn();
    } catch (error) {
      state.fail(error);
    } finally {
      setLoading(false);
    }
  };
  let parsed: any = {},
    invalid = false;
  try {
    parsed = JSON.parse(config);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
      parsed = {};
      invalid = true;
    }
  } catch {
    invalid = true;
  }
  const mode = session?.mode || state.settings.approvalMode;
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget)
          useStudio.setState({ settingsOpen: false });
      }}
    >
      <section
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("工作台设置")}
      >
        <header>
          <div>
            <SlidersHorizontal size={19} />
            <div>
              <h2>{t("工作台设置")}</h2>
              <p>{t("为你的工作方式，做好准备。")}</p>
            </div>
          </div>
          <button
            className="icon-btn"
            title={t("关闭设置")}
            onClick={() => useStudio.setState({ settingsOpen: false })}
          >
            <X size={18} />
          </button>
        </header>
        <div className="settings-body">
          <nav>
            {[
              {
                id: "general",
                name: t("通用与权限"),
                icon: <SlidersHorizontal size={15} />,
              },
              {
                id: "tools",
                name: t("工具与规则"),
                icon: <PlugZap size={15} />,
              },
              { id: "engines", name: t("引擎与模型"), icon: <Cpu size={15} /> },
            ].map((item) => (
              <button
                className={tab === item.id ? "selected" : ""}
                key={item.id}
                onClick={() => setTab(item.id)}
              >
                {item.icon}
                {item.name}
              </button>
            ))}
          </nav>
          <div className="settings-content">
            {tab === "general" && (
              <>
                <div className="setting-heading">
                  <h3>{t("外观与工作区")}</h3>
                  <p>{t("清晰、专注的本地工作环境。")}</p>
                </div>
                <div className="setting-row">
                  <span>
                    {state.settings.locale === "en-US"
                      ? "Language"
                      : "界面语言"}
                  </span>
                  <select
                    aria-label="Language / 界面语言"
                    value={state.settings.locale}
                    onChange={(e) =>
                      state.updateSettings({
                        locale: e.target.value as "zh-CN" | "en-US",
                      })
                    }
                  >
                    <option value="zh-CN">简体中文</option>
                    <option value="en-US">English</option>
                  </select>
                </div>
                <div className="setting-row">
                  <span>{t("界面主题")}</span>
                  <div className="theme-picker">
                    <button
                      className={
                        state.settings.theme === "dark" ? "selected" : ""
                      }
                      onClick={() => state.updateSettings({ theme: "dark" })}
                    >
                      <Moon size={14} />
                      {t("深色")}
                    </button>
                    <button
                      className={
                        state.settings.theme === "light" ? "selected" : ""
                      }
                      onClick={() => state.updateSettings({ theme: "light" })}
                    >
                      <Sun size={14} />
                      {t("浅色")}
                    </button>
                  </div>
                </div>
                <div className="setting-row">
                  <span>{t("任务完成通知")}</span>
                  <input
                    aria-label={t("任务完成通知")}
                    type="checkbox"
                    checked={state.settings.notify}
                    onChange={(e) =>
                      state.updateSettings({ notify: e.target.checked })
                    }
                  />
                </div>
                <div className="setting-workspace">
                  <small>{t("默认工作区 · 新会话使用")}</small>
                  <code>{state.settings.workspaceDir || t("尚未选择")}</code>
                  <button
                    className="subtle-btn"
                    onClick={() => void state.chooseWorkspace()}
                  >
                    <FolderOpen size={13} />
                    {t("打开其他工作区")}
                  </button>
                </div>
                <div className="setting-heading">
                  <h3>
                    <ShieldCheck size={15} />
                    {t("执行权限")}
                  </h3>
                  <p>
                    {t(
                      "同时应用于当前会话与新会话默认值。执行中的会话结束后可调整。",
                    )}
                  </p>
                </div>
                <div className="permission-options">
                  {Object.entries(modeLabels).map(([id, label]) => (
                    <button
                      key={id}
                      disabled={isBusy(session)}
                      className={mode === id ? "selected" : ""}
                      onClick={() => {
                        state.updateSettings({ approvalMode: id as Mode });
                        if (session) state.updateSession({ mode: id as Mode });
                      }}
                    >
                      <span>
                        <strong>{t(label)}</strong>
                        <small>
                          {
                            (
                              {
                                default: t("关键操作由你逐项批准"),
                                auto_edit:
                                  t("自动编辑文件，其他操作按策略审批"),
                                plan: t("先探索与规划，保持只读"),
                                yolo: t("允许 Agent 自动执行所有工具操作"),
                              } as Record<string, string>
                            )[id]
                          }
                        </small>
                      </span>
                      {mode === id && <CheckCircle2 size={16} />}
                    </button>
                  ))}
                </div>
                <div className="setting-heading">
                  <h3>{t("运行环境")}</h3>
                  <p>{t("来自桌面客户端实际检测结果。")}</p>
                </div>
                <button
                  className="primary-btn"
                  onClick={() =>
                    useStudio.setState({ settingsOpen: false, setupOpen: true })
                  }
                >
                  <ShieldCheck size={14} />
                  {state.settings.locale === "en-US"
                    ? "Sign in / check Gemini connection"
                    : "登录 / 验证 Gemini 连接"}
                </button>
                <dl className="environment-list">
                  <dt>Gemini CLI</dt>
                  <dd>{state.environment?.cli || t("未检测到")}</dd>
                  <dt>Node / Electron</dt>
                  <dd>
                    {state.environment?.node || "—"} /{" "}
                    {state.environment?.electron || "—"}
                  </dd>
                  <dt>Git</dt>
                  <dd>{state.environment?.git || t("未检测到")}</dd>
                  <dt>{t("平台")}</dt>
                  <dd>{state.environment?.platform || t("浏览器预览")}</dd>
                </dl>
                {state.environment?.error && (
                  <div className="info-banner">{state.environment.error}</div>
                )}
              </>
            )}
            {tab === "tools" && (
              <>
                <div className="setting-heading">
                  <h3>{t("MCP 服务")}</h3>
                  <p>
                    {t(
                      "编辑当前项目 .gemini/settings.json。首次授权可在内置终端使用 Gemini CLI 完成。",
                    )}
                  </p>
                </div>
                {Object.entries(parsed.mcpServers || {}).map(
                  ([name, value]: [string, any]) => (
                    <div className="mcp-row" key={name}>
                      <PlugZap size={15} />
                      <span>
                        <strong>{name}</strong>
                        <small>
                          {value.command ||
                            value.httpUrl ||
                            value.url ||
                            t("服务配置")}
                        </small>
                      </span>
                      <label>
                        <input
                          type="checkbox"
                          checked={!parsed.mcp?.excluded?.includes(name)}
                          onChange={(e) => {
                            const excluded = new Set<string>(
                              parsed.mcp?.excluded || [],
                            );
                            if (e.target.checked) excluded.delete(name);
                            else excluded.add(name);
                            setConfig(
                              JSON.stringify(
                                {
                                  ...parsed,
                                  mcp: {
                                    ...parsed.mcp,
                                    excluded: [...excluded],
                                  },
                                },
                                null,
                                2,
                              ),
                            );
                          }}
                        />
                        {t("启用")}
                      </label>
                      <button
                        className="icon-btn"
                        title={t("移除此服务配置")}
                        onClick={() => {
                          const servers = { ...parsed.mcpServers };
                          delete servers[name];
                          setConfig(
                            JSON.stringify(
                              { ...parsed, mcpServers: servers },
                              null,
                              2,
                            ),
                          );
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ),
                )}
                <button
                  className="subtle-btn"
                  onClick={() => {
                    const name = prompt(t("MCP 服务名称"));
                    if (!name) return;
                    const url = prompt(t("远程 MCP 服务 HTTPS 地址"));
                    if (!url) return;
                    try {
                      if (new URL(url).protocol !== "https:")
                        throw new Error(t("远程服务需要 HTTPS 地址"));
                      setConfig(
                        JSON.stringify(
                          {
                            ...parsed,
                            mcpServers: {
                              ...parsed.mcpServers,
                              [name]: { httpUrl: url },
                            },
                          },
                          null,
                          2,
                        ),
                      );
                    } catch (error) {
                      state.fail(error);
                    }
                  }}
                >
                  <Plus size={13} />
                  {t("添加远程服务")}
                </button>
                <label className="field-label">
                  {t("项目配置 JSON")}{" "}
                  {invalid && (
                    <span className="error-text">{t("格式无效")}</span>
                  )}
                </label>
                <textarea
                  className="config-editor"
                  aria-label={t("项目 MCP 配置")}
                  spellCheck={false}
                  value={config}
                  onChange={(e) => setConfig(e.target.value)}
                />
                <label className="field-label">
                  {t("项目规则 · GEMINI.md")}
                </label>
                <textarea
                  className="rules-editor"
                  aria-label={t("项目规则")}
                  placeholder={t("项目约定、代码风格、测试命令…")}
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                />
                <div className="setting-heading">
                  <h3>{t("已发现的技能")}</h3>
                  <p>{t("项目及用户 .gemini/skills 目录中的技能。")}</p>
                </div>
                {skills.length ? (
                  skills.map((skill) => (
                    <div className="skill-row" key={skill.path}>
                      <FileIcon />
                      <span>
                        {skill.name}
                        <small title={skill.path}>{skill.path}</small>
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="empty-small">
                    {t(
                      "尚未发现技能。可在终端使用 gemini skills install 安装。",
                    )}
                  </div>
                )}
                <button
                  className="primary-btn"
                  disabled={invalid || loading || isBusy(session)}
                  onClick={() =>
                    void perform(async () => {
                      await window.studio?.saveConfiguration(
                        root,
                        config,
                        rules,
                      );
                      state.toast(t("项目配置已保存，下次运行会重新加载"));
                    })
                  }
                >
                  <Save size={14} />
                  {t("保存工具配置与规则")}
                </button>
              </>
            )}
            {tab === "engines" && (
              <>
                <div className="setting-heading">
                  <h3>{t("Agent 引擎")}</h3>
                  <p>
                    {t(
                      "内置 Gemini CLI，也可以连接兼容 ACP 的本地 Agent 适配器。",
                    )}
                  </p>
                </div>
                <label className="field-label">{t("默认引擎")}</label>
                <select
                  className="settings-input"
                  value={session?.engine || state.settings.engine}
                  disabled={isBusy(session)}
                  onChange={(e) => {
                    state.updateSettings({ engine: e.target.value });
                    if (session)
                      state.updateSession({ engine: e.target.value });
                  }}
                >
                  {state.settings.engines.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <div className="setting-heading">
                  <h3>{t("添加 ACP 引擎")}</h3>
                  <p>
                    {t(
                      "填写可执行程序路径和 JSON 参数数组；通过标准输入输出进行 ACP 通信。",
                    )}
                  </p>
                </div>
                <input
                  className="settings-input"
                  placeholder={t("引擎名称")}
                  aria-label={t("引擎名称")}
                  value={engine.name}
                  onChange={(e) =>
                    setEngine({ ...engine, name: e.target.value })
                  }
                />
                <input
                  className="settings-input"
                  placeholder={t("可执行文件，例如 C:\\…\\node.exe")}
                  aria-label={t("引擎可执行文件")}
                  value={engine.executable}
                  onChange={(e) =>
                    setEngine({ ...engine, executable: e.target.value })
                  }
                />
                <textarea
                  className="settings-input"
                  aria-label={t("引擎参数")}
                  placeholder='["path/to/adapter.js"]'
                  value={engine.args}
                  onChange={(e) =>
                    setEngine({ ...engine, args: e.target.value })
                  }
                />
                <button
                  className="subtle-btn"
                  disabled={!engine.name || !engine.executable}
                  onClick={() => {
                    try {
                      const args = JSON.parse(engine.args);
                      if (
                        !Array.isArray(args) ||
                        args.some((a) => typeof a !== "string")
                      )
                        throw new Error(t("参数必须是字符串数组"));
                      const entry: Engine = {
                        id: crypto.randomUUID(),
                        name: engine.name,
                        executable: engine.executable,
                        args,
                      };
                      state.updateSettings({
                        engines: [...state.settings.engines, entry],
                      });
                      setEngine({ name: "", executable: "", args: "[]" });
                      state.toast(t("引擎已添加"));
                    } catch (error) {
                      state.fail(error);
                    }
                  }}
                >
                  <Plus size={13} />
                  {t("添加引擎")}
                </button>
                {state.settings.engines
                  .filter((e) => e.id !== "gemini")
                  .map((item) => (
                    <div className="setting-row" key={item.id}>
                      <span>{item.name}</span>
                      <button
                        className="icon-btn"
                        title={t("移除引擎")}
                        disabled={
                          isBusy(session) ||
                          state.sessions.some(
                            (s) => s.engine === item.id && isBusy(s),
                          )
                        }
                        onClick={() => {
                          state.updateSettings({
                            engines: state.settings.engines.filter(
                              (e) => e.id !== item.id,
                            ),
                            engine: "gemini",
                          });
                          if (session?.engine === item.id)
                            state.updateSession({ engine: "gemini" });
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                <div className="setting-heading">
                  <h3>{t("模型")}</h3>
                  <p>{t("从 CLI 获取可用模型，或输入你的配置模型名称。")}</p>
                </div>
                <button
                  className="subtle-btn"
                  disabled={loading}
                  onClick={() =>
                    void perform(async () => {
                      const models = await window.studio?.models(root);
                      if (models?.length) {
                        useStudio.setState({ models: ["auto", ...models] });
                        state.toast(t`发现 ${models.length} 个模型`);
                      } else
                        state.toast(
                          t("没有获取到模型列表，可手动输入模型名称"),
                        );
                    })
                  }
                >
                  <RefreshCw size={13} />
                  {t("刷新模型列表")}
                </button>
                <div className="model-input">
                  <input
                    className="settings-input"
                    aria-label={t("自定义模型名称")}
                    placeholder={t("模型名称")}
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                  />
                  <button
                    className="subtle-btn"
                    disabled={!customModel.trim() || isBusy(session)}
                    onClick={() => {
                      const model = customModel.trim();
                      useStudio.setState({
                        models: [...new Set([...state.models, model])],
                      });
                      state.updateSettings({ selectedModel: model });
                      if (session) state.updateSession({ model });
                      setCustomModel("");
                    }}
                  >
                    {t("使用")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <footer>
          <span>{t("设置保存在本机 · Nexlio Studio 0.2")}</span>
          <button
            className="subtle-btn"
            onClick={() => useStudio.setState({ settingsOpen: false })}
          >
            {t("完成")}
          </button>
        </footer>
      </section>
    </div>
  );
}
function FileIcon() {
  return <Cpu size={15} />;
}
