import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Square,
  Paperclip,
  AtSign,
  X,
  Sparkles,
  Code2,
  Bug,
  BookOpen,
  ArrowUpRight,
  Copy,
  GitFork,
  RotateCcw,
  Check,
  ChevronDown,
  ShieldCheck,
  Clock3,
  FileText,
  ListChecks,
  TerminalSquare,
  Pencil,
} from "lucide-react";
import { useStudio, activeSession, isBusy, modeLabels } from "./store";
import type { Attachment, FileEntry, Message, Mode, Tool } from "./types";
import { Markdown } from "./Markdown";
import { basename, emptyMessages } from "./utils";

function ToolCard({ tool }: { tool: Tool }) {
  return (
    <details className={`tool-card ${tool.status}`}>
      <summary>
        <TerminalSquare size={14} />
        <span>{tool.title}</span>
        <span className="tool-status">
          {(
            {
              completed: t("已完成"),
              failed: t("失败"),
              in_progress: t("执行中"),
              pending: t("待执行"),
              cancelled: t("已停止"),
            } as Record<string, string>
          )[tool.status] || tool.status}
        </span>
        <ChevronDown size={12} />
      </summary>
      <div className="tool-details">
        {tool.input !== undefined && (
          <>
            <small>{t("输入参数")}</small>
            <pre>
              {typeof tool.input === "string"
                ? tool.input
                : JSON.stringify(tool.input, null, 2)}
            </pre>
          </>
        )}
        {tool.output !== undefined && (
          <>
            <small>{t("执行结果")}</small>
            <pre>
              {typeof tool.output === "string"
                ? tool.output
                : JSON.stringify(tool.output, null, 2)}
            </pre>
          </>
        )}
        {tool.content?.map((content, i) =>
          content.type === "content" && content.content?.text ? (
            <pre key={i}>{content.content.text}</pre>
          ) : content.type === "diff" ? (
            <div className="inline-diff" key={i}>
              <small>{content.path}</small>
              <pre className="removed">{content.oldText}</pre>
              <pre className="added">{content.newText}</pre>
            </div>
          ) : (
            <pre key={i}>{JSON.stringify(content, null, 2)}</pre>
          ),
        )}
      </div>
    </details>
  );
}
function MessageView({
  message,
  index,
  running,
}: {
  message: Message;
  index: number;
  running: boolean;
}) {
  const state = useStudio(),
    [copied, setCopied] = useState(false);
  const user = message.role === "user";
  return (
    <article
      className={`chat-message ${user ? "user-message" : "assistant-message"}`}
    >
      <div className={`message-avatar ${user ? "" : "agent-avatar"}`}>
        {user ? t("你") : <Sparkles size={16} />}
      </div>
      <div className="message-body">
        <div className="message-meta">
          <strong>
            {user ? t("你") : message.role === "system" ? t("系统") : "Nexlio"}
          </strong>
          {!user && <span className="agent-badge">AGENT</span>}
          <time>
            {new Date(message.time).toLocaleTimeString("zh-CN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </div>
        {message.thinking && (
          <details className="thinking">
            <summary>
              <Sparkles size={12} />
              {t("思考过程")}
              <ChevronDown size={12} />
            </summary>
            <pre>{message.thinking}</pre>
          </details>
        )}
        {message.tools.length > 0 && (
          <div className="tool-list">
            {message.tools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        )}
        {message.text &&
          (user ? (
            <div className="user-text">{message.text}</div>
          ) : (
            <Markdown text={message.text} />
          ))}
        {message.attachments && message.attachments.length > 0 && (
          <div className="message-attachments">
            {message.attachments.map((a) => (
              <details key={a.id}>
                <summary>
                  <Paperclip size={12} />
                  {a.name}
                </summary>
                {a.data ? (
                  <img
                    alt={a.name}
                    src={`data:${a.mimeType};base64,${a.data}`}
                  />
                ) : (
                  <pre>{a.text}</pre>
                )}
              </details>
            ))}
          </div>
        )}
        {!user && !message.text && !message.tools.length && running && (
          <div className="thinking-indicator">
            <i />
            <i />
            <i />
            <span>{t("正在连接与分析任务…")}</span>
          </div>
        )}
        {message.runId && state.logs[message.runId] && (
          <details className="thinking">
            <summary>
              <TerminalSquare size={12} />
              {state.settings.locale === "en-US" ? "Execution log" : "执行日志"}
              <ChevronDown size={12} />
            </summary>
            <pre>{state.logs[message.runId]}</pre>
          </details>
        )}
        <div className="message-actions">
          <button
            title={t("复制消息")}
            onClick={() =>
              navigator.clipboard
                .writeText(message.text)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
                .catch(state.fail)
            }
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
          <button
            title={t("从此处分叉会话")}
            disabled={running}
            onClick={() => state.forkSession(index + 1)}
          >
            <GitFork size={13} />
          </button>
          {user && (
            <button
              title={t("编辑并在新分支重试")}
              disabled={running}
              onClick={() => {
                state.forkSession(index);
                useStudio.setState({ draft: message.text });
              }}
            >
              <Pencil size={13} />
            </button>
          )}
          {message.checkpoint && !running && (
            <button
              onClick={() => {
                useStudio.setState({
                  checkpoint: message.checkpoint!,
                  right: "changes",
                });
              }}
              title={t("查看本轮变更及恢复检查点")}
            >
              <RotateCcw size={13} />
              {t("本轮变更")}
            </button>
          )}
          {message.duration !== undefined && (
            <span>
              <Clock3 size={11} />
              {(message.duration / 1000).toFixed(1)}s
              {message.tokens !== undefined &&
                ` · ${message.tokens.toLocaleString()} tokens`}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
export function Chat() {
  const state = useStudio(),
    session = activeSession(state),
    end = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    [follow, setFollow] = useState(true);
  const messages = session?.messages || emptyMessages,
    running = isBusy(session);
  useEffect(() => {
    if (follow)
      end.current?.scrollIntoView({ behavior: running ? "instant" : "smooth" });
  }, [messages, follow, running]);
  const prompts = [
    {
      icon: <Code2 size={19} />,
      title: t("理解这个项目"),
      subtitle: t("梳理架构与核心代码"),
      text: t("请分析当前项目的架构、主要入口和核心代码流程。"),
    },
    {
      icon: <Bug size={19} />,
      title: t("排查一个问题"),
      subtitle: t("定位异常并验证修复"),
      text: t("请检查当前项目中的明显问题，先说明发现和修复计划，等待我确认。"),
    },
    {
      icon: <ListChecks size={19} />,
      title: t("审查代码变更"),
      subtitle: t("检查逻辑与潜在回归"),
      text: t(
        "请审查当前工作区的未提交变更，按严重程度报告问题并引用代码位置。",
      ),
    },
    {
      icon: <BookOpen size={19} />,
      title: t("完善项目文档"),
      subtitle: t("让项目更容易上手"),
      text: t("请查看项目文档，整理需要完善的安装、运行、测试和架构说明。"),
    },
  ];
  return (
    <>
      <div
        className="conversation-scroll"
        ref={scroll}
        onScroll={() => {
          const el = scroll.current;
          if (el)
            setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 100);
        }}
      >
        {!messages.length ? (
          <div className="welcome">
            <div className="welcome-eyebrow">
              <span />
              {t("让想法，开始运行")}
            </div>
            <div className="welcome-logo">
              <Sparkles size={32} />
            </div>
            <h1>{t("一起构建，下一个可能。")}</h1>
            <p>
              {t("从理解代码到完成修改，Nexlio 与你并肩工作。")}
              <br />
              {t("选择工作区，然后告诉我你想做什么。")}
            </p>
            <div className="prompt-grid">
              {prompts.map((p) => (
                <button
                  key={p.title}
                  onClick={() => useStudio.setState({ draft: p.text })}
                >
                  <span className="prompt-icon">{p.icon}</span>
                  <strong>{p.title}</strong>
                  <small>{p.subtitle}</small>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
            <div className="welcome-footnote">
              <ShieldCheck size={13} />
              {t("你的项目在本地执行 · 每个关键步骤由你掌控")}
            </div>
          </div>
        ) : (
          <div className="message-column">
            {messages.map((message, index) => (
              <MessageView
                key={message.id}
                message={message}
                index={index}
                running={running && index === messages.length - 1}
              />
            ))}
            <div ref={end} />
          </div>
        )}
      </div>
      {!follow && (
        <button
          className="jump-latest"
          onClick={() => {
            setFollow(true);
            end.current?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <ChevronDown size={14} />
          {t("回到最新消息")}
        </button>
      )}
      <Composer key={session?.id || "empty"} />
    </>
  );
}

function Composer() {
  const state = useStudio(),
    session = activeSession(state),
    running = isBusy(session),
    root = session?.cwd || state.settings.workspaceDir;
  const [attachments, setAttachments] = useState<Attachment[]>([]),
    [context, setContext] = useState(false),
    [query, setQuery] = useState(""),
    [files, setFiles] = useState<FileEntry[]>([]),
    [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = textarea.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 180) + "px";
    }
  }, [state.draft]);
  useEffect(() => {
    let alive = true;
    if (!context || !root) return;
    const timer = setTimeout(
      () =>
        window.studio
          ?.searchFiles(root, query)
          .then((items) => {
            if (alive) setFiles(items);
          })
          .catch(state.fail),
      150,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [context, query, root, state.fail]);
  const addFiles = async (selected: File[]) => {
    setLoading(true);
    try {
      const loaded = await Promise.all(
        selected.map(async (file) => {
          if (file.size > 5 * 1024 * 1024)
            throw new Error(t`${file.name} 超过 5 MB 限制`);
          if (file.type.startsWith("image/"))
            return new Promise<Attachment>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({
                  id: crypto.randomUUID(),
                  name: file.name,
                  data: String(reader.result).split(",")[1],
                  mimeType: file.type,
                });
              reader.onerror = () => reject(new Error(t("图片读取失败")));
              reader.readAsDataURL(file);
            });
          if (file.size > 1024 * 1024)
            throw new Error(t`${file.name} 文本附件超过 1 MB`);
          const text = await file.text();
          if (
            text.includes("\0") ||
            /\.(pdf|zip|exe|docx|xlsx|pptx)$/i.test(file.name)
          )
            throw new Error(t`${file.name} 暂不支持，请转换为文本或图片`);
          return {
            id: crypto.randomUUID(),
            name: file.name,
            text,
            mimeType: file.type || "text/plain",
          };
        }),
      );
      setAttachments((previous) => [...previous, ...loaded]);
    } catch (error) {
      state.fail(error);
    } finally {
      setLoading(false);
    }
  };
  const send = () => {
    if (loading || !(state.draft.trim() || attachments.length)) return;
    void state.send(state.draft, attachments);
    useStudio.setState({ draft: "" });
    setAttachments([]);
    setContext(false);
  };
  const changeMode = (mode: Mode) => {
    state.updateSettings({ approvalMode: mode });
    if (session) state.updateSession({ mode });
  };
  return (
    <div className="composer-area">
      {state.approvals
        .filter((a) => a.sessionId === session?.id)
        .map((a) => (
          <div className="approval-card" key={a.id}>
            <div>
              <ShieldCheck size={17} />
              <strong>{a.title}</strong>
              <span>{t("需要你的授权")}</span>
            </div>
            <pre>{JSON.stringify(a.detail, null, 2)}</pre>
            <footer>
              {a.options.map((option) => (
                <button
                  className={
                    option.kind.startsWith("allow")
                      ? "primary-btn"
                      : "subtle-btn"
                  }
                  key={option.optionId}
                  onClick={() => void state.approve(a.id, option.optionId)}
                >
                  {option.name}
                </button>
              ))}
            </footer>
          </div>
        ))}
      {session?.plan?.length ? (
        <details className="plan-card">
          <summary>
            <ListChecks size={14} />
            {t("执行计划")}
            <span>
              {session.plan.filter((p) => p.status === "completed").length}/
              {session.plan.length}
            </span>
            <ChevronDown size={13} />
          </summary>
          <ol>
            {session.plan.map((step, i) => (
              <li className={step.status} key={i}>
                <span>{step.status === "completed" ? "✓" : i + 1}</span>
                {step.content}
              </li>
            ))}
          </ol>
          {session.mode === "plan" && !running && (
            <button
              className="subtle-btn"
              onClick={() => {
                changeMode("default");
                useStudio.setState({
                  draft: t("请按照已确认的计划开始实施，并验证结果。"),
                });
              }}
            >
              {t("批准计划并准备执行")}
              <ArrowUpRight size={13} />
            </button>
          )}
        </details>
      ) : null}
      {!!session?.queue.length && (
        <div className="queue-list">
          {!running && (
            <button className="subtle-btn" onClick={() => state.resumeQueue()}>
              <ArrowUp size={12} />
              {t("继续排队任务")}
            </button>
          )}
          {session.queue.map((item, i) => (
            <div key={i}>
              <Clock3 size={12} />
              <span>
                {t("排队")}
                {i + 1} · {item.text || t("附件任务")}
              </span>
              <button
                title={t("移除排队消息")}
                onClick={() => state.removeQueued(i)}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div
        className="composer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        {context && (
          <div className="context-picker">
            <div className="search-field">
              <AtSign size={14} />
              <input
                autoFocus
                placeholder={t("查找并引用项目文件…")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="icon-btn" onClick={() => setContext(false)}>
                <X size={14} />
              </button>
            </div>
            <div>
              {files.map((file) => (
                <button
                  key={file.path}
                  onClick={async () => {
                    try {
                      const data = await window.studio?.readFile(
                        root,
                        file.path,
                      );
                      if (data)
                        setAttachments((a) => [
                          ...a,
                          {
                            id: crypto.randomUUID(),
                            name: file.name,
                            path: file.path,
                            text: data.text,
                          },
                        ]);
                      setContext(false);
                      useStudio.setState({
                        draft: state.draft.replace(/@[^\s@]*$/, ""),
                      });
                    } catch (error) {
                      state.fail(error);
                    }
                  }}
                >
                  <FileText size={14} />
                  <span>
                    {file.path.replace(root, "").replace(/^[\\/]/, "")}
                  </span>
                </button>
              ))}
              {!files.length && <small>{t("没有匹配文件")}</small>}
            </div>
          </div>
        )}
        {attachments.length > 0 && (
          <div className="attachment-chips">
            {attachments.map((a) => (
              <span key={a.id}>
                {a.data ? (
                  <img src={`data:${a.mimeType};base64,${a.data}`} alt="" />
                ) : (
                  <FileText size={13} />
                )}
                <span title={a.path || a.name}>{a.name}</span>
                <button
                  aria-label={t`移除 ${a.name}`}
                  onClick={() =>
                    setAttachments((all) =>
                      all.filter((item) => item.id !== a.id),
                    )
                  }
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          ref={textarea}
          aria-label={t("给 Agent 的指令")}
          value={state.draft}
          placeholder={
            running
              ? t("补充下一步指令，发送后加入队列…")
              : t("描述你的想法，或用 @ 引用项目文件…")
          }
          rows={2}
          onChange={(e) => {
            useStudio.setState({ draft: e.target.value });
            const match = e.target.value.match(/@([^\s@]*)$/);
            if (match) {
              setContext(true);
              setQuery(match[1]);
            }
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
            if (e.key === "Escape") setContext(false);
          }}
          onPaste={(e) => {
            const images = Array.from(e.clipboardData.files);
            if (images.length) {
              e.preventDefault();
              void addFiles(images);
            }
          }}
        />
        <div className="composer-toolbar">
          <div>
            <input
              type="file"
              hidden
              multiple
              ref={input}
              onChange={(e) => {
                void addFiles(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <button
              title={t("添加文本或图片附件")}
              className="icon-btn"
              disabled={loading}
              onClick={() => input.current?.click()}
            >
              <Paperclip size={16} />
            </button>
            <button
              title={t("引用项目文件")}
              className="icon-btn"
              onClick={() => {
                setContext(!context);
                setQuery("");
              }}
            >
              <AtSign size={16} />
            </button>
            <span className="toolbar-divider" />
            <select
              aria-label={t("执行权限")}
              value={session?.mode || state.settings.approvalMode}
              disabled={running}
              onChange={(e) => changeMode(e.target.value as Mode)}
            >
              {Object.entries(modeLabels).map(([mode, label]) => (
                <option value={mode} key={mode}>
                  {t(label)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <select
              aria-label={t("模型选择")}
              value={session?.model || state.settings.selectedModel}
              disabled={running}
              onChange={(e) => {
                state.updateSettings({ selectedModel: e.target.value });
                if (session) state.updateSession({ model: e.target.value });
              }}
            >
              {[
                ...new Set([
                  "auto",
                  session?.model || state.settings.selectedModel,
                  ...state.models,
                ]),
              ].map((model) => (
                <option key={model} value={model}>
                  {model === "auto" ? t("Auto · 自动选择") : model}
                </option>
              ))}
            </select>
            {running && (
              <button
                className="stop-btn"
                title={t("停止当前任务")}
                onClick={() => void state.stop()}
              >
                <Square size={12} />
              </button>
            )}
            <button
              className="send-btn"
              aria-label={running ? t("加入消息队列") : t("发送消息")}
              disabled={loading || !(state.draft.trim() || attachments.length)}
              onClick={send}
            >
              <ArrowUp size={18} />
            </button>
          </div>
        </div>
      </div>
      <div className="composer-caption">
        <span>
          <span className={`status-dot ${session?.status || "idle"}`} />
          {running
            ? session?.status === "waiting"
              ? t("等待你的授权")
              : t("Agent 正在执行 · 支持排队补充指令")
            : `${basename(root)} · ${t(modeLabels[session?.mode || state.settings.approvalMode])}`}
        </span>
        <span>
          {t("Enter 发送")}
          <span>·</span>
          {t("Shift Enter 换行")}
        </span>
      </div>
    </div>
  );
}
