import { t } from "./i18n";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  PanelLeft,
  TerminalSquare,
  GitCompareArrows,
  Settings2,
  Search,
  ChevronRight,
  ChevronDown,
  GitFork,
  Download,
  X,
  Layers,
  Plus,
  FileCode2,
  MessageSquare,
  LoaderCircle,
  CircleHelp,
} from "lucide-react";
import { useStudio, activeSession, isBusy } from "./store";
import { Sidebar } from "./Sidebar";
import { Chat } from "./Chat";
import { Inspector } from "./Inspector";
import { basename, editorDrafts } from "./utils";
import { Settings } from "./Settings";
import { Onboarding } from "./Onboarding";
import type { FileEntry } from "./types";
const Terminal = lazy(() => import("./Terminal"));

function Palette() {
  const state = useStudio(),
    session = activeSession(state),
    root = session?.cwd || state.settings.workspaceDir;
  const [query, setQuery] = useState(""),
    [response, setResponse] = useState<{
      query: string;
      files: FileEntry[];
    } | null>(null),
    [index, setIndex] = useState(0);
  useEffect(() => {
    let alive = true;
    if (query) {
      const timer = setTimeout(
        () =>
          window.studio
            ?.searchFiles(root, query)
            .then((items) => {
              if (alive) setResponse({ query, files: items.slice(0, 8) });
            })
            .catch(state.fail),
        150,
      );
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }
  }, [query, root, state.fail]);
  const files = response?.query === query ? response.files : [];
  const commands = [
    {
      title: t("新建会话"),
      hint: "Ctrl N",
      icon: <Plus size={16} />,
      run: () => state.newSession(),
    },
    {
      title: t("打开工作区"),
      hint: t("项目"),
      icon: <Layers size={16} />,
      run: () => void state.chooseWorkspace(),
    },
    {
      title: t("显示 / 隐藏终端"),
      hint: "Ctrl J",
      icon: <TerminalSquare size={16} />,
      run: () => useStudio.setState({ terminal: !state.terminal }),
    },
    {
      title: t("审查代码变更"),
      hint: "Git",
      icon: <GitCompareArrows size={16} />,
      run: () => useStudio.setState({ right: "changes" }),
    },
    {
      title: t("工作台设置"),
      hint: "Ctrl ,",
      icon: <Settings2 size={16} />,
      run: () => useStudio.setState({ settingsOpen: true }),
    },
    ...state.sessions.map((s) => ({
      title: s.title,
      hint: basename(s.cwd),
      icon: <MessageSquare size={16} />,
      run: () => state.selectSession(s.id),
    })),
  ].filter((c) => c.title.toLowerCase().includes(query.toLowerCase()));
  const matches = [
    ...files.map((file) => ({
      title: file.name,
      hint: file.path.replace(root, ""),
      icon: <FileCode2 size={16} />,
      run: () => void state.openFile(file.path),
    })),
    ...commands,
  ].slice(0, 16);
  const run = (i: number) => {
    matches[i]?.run();
    useStudio.setState({ paletteOpen: false });
  };
  return (
    <div
      className="modal-backdrop palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget)
          useStudio.setState({ paletteOpen: false });
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={t("命令与文件搜索")}
      >
        <div className="palette-input">
          <Search size={20} />
          <input
            autoFocus
            aria-label={t("搜索命令、会话和文件")}
            placeholder={t("搜索命令、会话或项目文件…")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) =>
                  matches.length ? (i + 1) % matches.length : 0,
                );
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) =>
                  matches.length
                    ? (i - 1 + matches.length) % matches.length
                    : 0,
                );
              }
              if (e.key === "Enter") run(index);
            }}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-results">
          {matches.map((match, i) => (
            <button
              className={i === index ? "selected" : ""}
              key={i}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(i)}
            >
              {match.icon}
              <span>{match.title}</span>
              <small>{match.hint}</small>
              <ChevronRight size={13} />
            </button>
          ))}
          {!matches.length && (
            <div className="empty-small">{t("没有匹配的命令或文件")}</div>
          )}
        </div>
        <footer>
          {t("↑ ↓ 选择")}
          <span>{t("↵ 执行")}</span>
        </footer>
      </div>
    </div>
  );
}

export function Workbench() {
  const state = useStudio(),
    session = activeSession(state),
    [sidebar, setSidebar] = useState(true),
    [inspectorWidth, setInspectorWidth] = useState(450),
    [terminalHeight, setTerminalHeight] = useState(250),
    root = session?.cwd || state.settings.workspaceDir;
  const headerMenu = useRef<HTMLDivElement>(null),
    [menu, setMenu] = useState(false);
  useEffect(() => {
    void useStudio.getState().initialize();
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    document.documentElement.lang = state.settings.locale;
    document.title = session?.title
      ? `${session.title} · Nexlio`
      : "Nexlio Studio";
  }, [state.settings.theme, state.settings.locale, session?.title]);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === "Escape") {
        useStudio.setState({ settingsOpen: false, paletteOpen: false });
        setMenu(false);
      }
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (["k", "p", "n", "j", "b", ","].includes(key)) e.preventDefault();
      const current = useStudio.getState();
      if (key === "k" || key === "p")
        useStudio.setState({ paletteOpen: !current.paletteOpen });
      if (key === "n") current.newSession();
      if (key === "j") useStudio.setState({ terminal: !current.terminal });
      if (key === "b") setSidebar((value) => !value);
      if (key === ",")
        useStudio.setState({ settingsOpen: !current.settingsOpen });
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (
        editorDrafts.size ||
        useStudio.getState().sessions.some((s) => isBusy(s))
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (!headerMenu.current?.contains(event.target as Node)) setMenu(false);
    };
    window.addEventListener("mousedown", click);
    return () => window.removeEventListener("mousedown", click);
  }, []);
  const drag = (e: React.PointerEvent, axis: "x" | "y") => {
    e.preventDefault();
    const start = axis === "x" ? e.clientX : e.clientY,
      initial = axis === "x" ? inspectorWidth : terminalHeight;
    const move = (event: PointerEvent) => {
      const size =
        initial + start - (axis === "x" ? event.clientX : event.clientY);
      if (axis === "x")
        setInspectorWidth(
          Math.max(320, Math.min(window.innerWidth - 500, size)),
        );
      else
        setTerminalHeight(
          Math.max(150, Math.min(window.innerHeight - 320, size)),
        );
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const working = state.sessions.filter((s) => isBusy(s)).length;
  return (
    <div className="studio-shell">
      {sidebar && <Sidebar close={() => setSidebar(false)} />}
      <div className="workbench-main">
        <header className="workbench-header">
          <div className="breadcrumb">
            {!sidebar && (
              <button
                className="icon-btn"
                title={t("显示侧栏")}
                onClick={() => setSidebar(true)}
              >
                <PanelLeft size={17} />
              </button>
            )}
            <span className="header-project">{basename(root)}</span>
            <ChevronRight size={13} />
            <strong>{session?.title || t("开始新会话")}</strong>
            {session?.worktree && <span className="agent-badge">WORKTREE</span>}
          </div>
          <div className="header-actions">
            <button
              className="command-button"
              title={t("命令与文件搜索 Ctrl K")}
              onClick={() => useStudio.setState({ paletteOpen: true })}
            >
              <Search size={14} />
              <span>{t("搜索与命令")}</span>
              <kbd>Ctrl K</kbd>
            </button>
            <span className="toolbar-divider" />
            <button
              className={`icon-btn ${state.terminal ? "selected" : ""}`}
              title={t("显示终端 Ctrl J")}
              onClick={() => useStudio.setState({ terminal: !state.terminal })}
            >
              <TerminalSquare size={17} />
            </button>
            <button
              className={`icon-btn ${state.right ? "selected" : ""}`}
              title={t("审查工作区变更")}
              onClick={() =>
                useStudio.setState({ right: state.right ? null : "changes" })
              }
            >
              <GitCompareArrows size={17} />
            </button>
            <button
              className="icon-btn"
              title={t("设置 Ctrl ,")}
              onClick={() => useStudio.setState({ settingsOpen: true })}
            >
              <Settings2 size={17} />
            </button>
          </div>
        </header>
        <div className="workbench-content">
          <main className="conversation-panel">
            <div className="conversation-heading">
              <span>
                <span className={`status-dot ${session?.status || "idle"}`} />
                {session?.status === "waiting"
                  ? t("等待授权")
                  : isBusy(session)
                    ? t("正在执行")
                    : session?.status === "error"
                      ? t("执行失败")
                      : session?.status === "cancelled"
                        ? t("已停止")
                        : t("准备就绪")}
                {working > 1 && (
                  <small>
                    {" "}
                    · {working}
                    {t("个任务执行中")}
                  </small>
                )}
              </span>
              <div ref={headerMenu} className="conversation-menu">
                <button
                  className="subtle-btn"
                  title={t("创建独立工作树，可并行执行任务")}
                  disabled={!window.studio || !state.git.isRepo}
                  onClick={async () => {
                    const name = prompt(
                      t("独立工作树名称（字母、数字、短横线）"),
                    );
                    if (!name || !window.studio) return;
                    try {
                      const cwd = await window.studio.worktree(root, name);
                      state.newSession(cwd);
                      state.updateSession({ worktree: true });
                      state.toast(t("已创建独立工作树，可以并行执行任务"));
                    } catch (error) {
                      state.fail(error);
                    }
                  }}
                >
                  <GitFork size={13} />
                  <span>{t("独立工作树")}</span>
                </button>
                <button
                  className="icon-btn"
                  aria-label={t("会话操作")}
                  onClick={() => setMenu(!menu)}
                >
                  <ChevronDown size={15} />
                </button>
                {menu && (
                  <div className="header-menu">
                    <button
                      disabled={!session}
                      onClick={() => {
                        state.forkSession();
                        setMenu(false);
                      }}
                    >
                      <GitFork size={14} />
                      {t("分叉当前会话")}
                    </button>
                    <button
                      disabled={!session}
                      onClick={() => {
                        if (session)
                          void window.studio
                            ?.exportSession(session)
                            .then((saved) => {
                              if (saved) state.toast(t("会话已导出"));
                            })
                            .catch(state.fail);
                        setMenu(false);
                      }}
                    >
                      <Download size={14} />
                      {t("导出 Markdown")}
                    </button>
                    <button
                      disabled={!session || isBusy(session)}
                      onClick={() => {
                        if (confirm(t("清空此会话的消息？文件修改会保留。")))
                          state.clear();
                        setMenu(false);
                      }}
                    >
                      <X size={14} />
                      {t("清空会话记录")}
                    </button>
                  </div>
                )}
              </div>
            </div>
            {!window.studio && (
              <div className="preview-mode-banner">
                <CircleHelp size={14} />
                {t("界面预览模式 · 本地文件、模型与终端功能请使用桌面客户端")}
              </div>
            )}
            {!state.ready ? (
              <div className="loading-screen">
                <LoaderCircle size={24} className="spin" />
                {t("正在恢复工作区…")}
              </div>
            ) : (
              <Chat key={state.activeId || "empty"} />
            )}
            {state.terminal && (
              <>
                <div
                  className="resize-handle horizontal"
                  onPointerDown={(e) => drag(e, "y")}
                />
                <div
                  style={{ height: terminalHeight }}
                  className="terminal-slot"
                >
                  <Suspense
                    fallback={
                      <div className="empty-small">{t("正在加载终端…")}</div>
                    }
                  >
                    <Terminal />
                  </Suspense>
                </div>
              </>
            )}
          </main>
          {state.right && (
            <>
              <div
                className="resize-handle"
                onPointerDown={(e) => drag(e, "x")}
              />
              <div className="inspector-slot" style={{ width: inspectorWidth }}>
                <Inspector />
              </div>
            </>
          )}
        </div>
        <footer className="statusbar">
          <span>
            <span className="status-dot done" />
            {window.studio ? t("本地桌面") : t("界面预览")}
            <span className="statusbar-divider" />
            {state.git.branch || t("文件夹工作区")}
          </span>
          <span>
            {working > 0 ? t`${working} 个任务执行中` : t("所有任务已就绪")}
            <span className="statusbar-divider" />
            Nexlio 0.2
          </span>
        </footer>
      </div>
      {state.error && (
        <div className="toast error-toast" role="alert">
          <span>{state.error}</span>
          <button
            className="icon-btn"
            aria-label={t("关闭错误")}
            onClick={() => useStudio.setState({ error: "" })}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {state.notice && (
        <div className="toast" role="status">
          <span>{state.notice}</span>
          <button
            className="icon-btn"
            aria-label={t("关闭提示")}
            onClick={() => useStudio.setState({ notice: "" })}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {state.settingsOpen && <Settings />}
      {state.paletteOpen && <Palette />}
      {state.setupOpen && <Onboarding />}
    </div>
  );
}
