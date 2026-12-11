import { t } from "./i18n";
import { useEffect, useState } from "react";
import {
  Plus,
  Search,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  FileCode2,
  MessageSquare,
  MoreHorizontal,
  GitBranch,
  PanelLeftClose,
  Layers,
  Settings2,
  FolderTree,
  RefreshCw,
} from "lucide-react";
import { useStudio, activeSession, isBusy } from "./store";
import type { FileEntry } from "./types";

import { basename } from "./utils";
function FileNode({
  item,
  root,
  depth = 0,
}: {
  item: FileEntry;
  root: string;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(false),
    [children, setChildren] = useState<FileEntry[]>([]);
  const version = useStudio((s) => s.changesVersion);
  useEffect(() => {
    let alive = true;
    if (expanded)
      window.studio
        ?.listFiles(root, item.path)
        .then((items) => {
          if (alive) setChildren(items);
        })
        .catch(useStudio.getState().fail);
    return () => {
      alive = false;
    };
  }, [expanded, root, item.path, version]);
  return (
    <>
      <button
        className="file-row"
        style={{ paddingLeft: 12 + depth * 15 }}
        title={item.path}
        onClick={() =>
          item.isDirectory
            ? setExpanded(!expanded)
            : void useStudio.getState().openFile(item.path)
        }
      >
        {item.isDirectory ? (
          expanded ? (
            <ChevronDown size={12} />
          ) : (
            <ChevronRight size={12} />
          )
        ) : (
          <span className="tree-spacer" />
        )}
        {item.isDirectory ? (
          <FolderOpen size={15} className="folder-icon" />
        ) : (
          <FileCode2 size={15} />
        )}
        <span>{item.name}</span>
      </button>
      {expanded &&
        children.map((child) => (
          <FileNode
            key={child.path}
            item={child}
            root={root}
            depth={depth + 1}
          />
        ))}
    </>
  );
}
export function Sidebar({ close }: { close: () => void }) {
  const state = useStudio(),
    session = activeSession(state),
    root = session?.cwd || state.settings.workspaceDir;
  const [search, setSearch] = useState(""),
    [response, setResponse] = useState<{
      query: string;
      root: string;
      items: FileEntry[];
    } | null>(null),
    [menu, setMenu] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!search || state.sidebar !== "files" || !root) return;
    const timer = setTimeout(() => {
      window.studio
        ?.searchFiles(root, search)
        .then((items) => {
          if (alive) setResponse({ query: search, root, items });
        })
        .catch(state.fail);
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search, state.sidebar, root, state.fail]);
  const results =
    response?.query === search && response?.root === root
      ? response.items
      : null;
  const sessions = state.sessions
    .filter((s) =>
      (s.title + s.cwd).toLowerCase().includes(search.toLowerCase()),
    )
    .toSorted((a, b) => b.updated - a.updated);
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <Layers size={20} />
        </div>
        <div>
          <strong>
            Nexlio<span> Studio</span>
          </strong>
          <small>YOUR AGENT WORKSPACE</small>
        </div>
        <button
          className="icon-btn muted"
          onClick={close}
          title={t("收起侧栏")}
        >
          <PanelLeftClose size={16} />
        </button>
      </div>
      <button
        className="workspace-button"
        onClick={() => void state.chooseWorkspace()}
        title={root}
      >
        <span className="workspace-avatar">
          {basename(root).slice(0, 1).toUpperCase()}
        </span>
        <span>
          <strong>{basename(root)}</strong>
          <small>{root ? t("本地工作区") : t("选择项目文件夹")}</small>
        </span>
        <FolderOpen size={15} />
      </button>
      <button className="new-chat" onClick={() => state.newSession()}>
        <Plus size={16} />
        {t("新建会话")}
        <kbd>Ctrl N</kbd>
      </button>
      <div className="sidebar-tabs">
        <button
          className={state.sidebar === "sessions" ? "selected" : ""}
          onClick={() => {
            useStudio.setState({ sidebar: "sessions" });
            setSearch("");
          }}
        >
          <MessageSquare size={14} />
          {t("会话")}
          <span>{state.sessions.length}</span>
        </button>
        <button
          className={state.sidebar === "files" ? "selected" : ""}
          onClick={() => {
            useStudio.setState({ sidebar: "files" });
            setSearch("");
          }}
        >
          <FolderTree size={14} />
          {t("文件")}
        </button>
      </div>
      <div className="search-field">
        <Search size={14} />
        <input
          aria-label={t("搜索会话或文件")}
          placeholder={
            state.sidebar === "sessions"
              ? t("搜索会话或项目…")
              : t("搜索工作区文件…")
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <kbd>⌘ K</kbd>
      </div>
      <div className="sidebar-scroll">
        <div className="section-label">
          {state.sidebar === "sessions" ? t("最近会话") : t("项目文件")}
          <button
            className="icon-btn"
            title={t("刷新工作区")}
            onClick={() => void state.refresh()}
          >
            <RefreshCw size={12} />
          </button>
        </div>
        {state.sidebar === "sessions" ? (
          sessions.length ? (
            sessions.map((s) => (
              <div
                className={`session-item ${s.id === state.activeId ? "active" : ""}`}
                key={s.id}
              >
                <button
                  className="session-select"
                  onClick={() => state.selectSession(s.id)}
                >
                  <span className={`status-dot ${s.status}`} />
                  <span>
                    <strong>{s.title}</strong>
                    <small>
                      {basename(s.cwd)}
                      <span>·</span>
                      {new Date(s.updated).toLocaleTimeString("zh-CN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {s.queue.length > 0 && t` · ${s.queue.length} 排队`}
                    </small>
                  </span>
                </button>
                <button
                  className="icon-btn session-more"
                  aria-label={t`管理 ${s.title}`}
                  onClick={() => setMenu(menu === s.id ? null : s.id)}
                >
                  <MoreHorizontal size={15} />
                </button>
                {menu === s.id && (
                  <div className="session-menu">
                    <button
                      onClick={() => {
                        const name = prompt(t("会话名称"), s.title);
                        if (name) state.renameSession(s.id, name);
                        setMenu(null);
                      }}
                    >
                      {t("重命名")}
                    </button>
                    <button
                      disabled={isBusy(s)}
                      onClick={() => {
                        if (confirm(t`删除“${s.title}”的本地会话记录？`))
                          state.deleteSession(s.id);
                        setMenu(null);
                      }}
                    >
                      {t("删除会话")}
                    </button>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="empty-small">
              <MessageSquare size={25} />
              <p>{t("从一个想法开始")}</p>
              <small>{t("创建会话，和 Agent 一起构建。")}</small>
            </div>
          )
        ) : (
          (results || state.files).map((item) => (
            <FileNode key={item.path} item={item} root={root} />
          ))
        )}
        {state.sidebar === "files" && !state.files.length && (
          <div className="empty-small">{t("打开文件夹后浏览项目文件")}</div>
        )}
      </div>
      <div className="sidebar-footer">
        <span>
          <GitBranch size={13} />
          {state.git.branch || t("本地工作区")}
        </span>
        <button
          className="icon-btn"
          onClick={() => useStudio.setState({ settingsOpen: true })}
          title={t("设置")}
        >
          <Settings2 size={16} />
        </button>
      </div>
      <div className="connection-label">
        <span
          className={`status-dot ${state.environment?.cli ? "done" : "idle"}`}
        />
        {window.studio
          ? state.environment?.cli
            ? `Gemini CLI ${state.environment.cli}`
            : t("CLI 未就绪")
          : t("浏览器预览")}
        <span className="local-badge">LOCAL</span>
      </div>
    </aside>
  );
}
