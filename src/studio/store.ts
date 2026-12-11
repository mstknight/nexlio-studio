import { t, setLanguage } from "./i18n";
import { create } from "zustand";
import type {
  Approval,
  Attachment,
  Environment,
  FileContent,
  FileEntry,
  GitState,
  Message,
  Mode,
  RunEvent,
  Session,
  Settings,
} from "./types";

export const defaults: Settings = {
  workspaceDir: "",
  selectedModel: "auto",
  approvalMode: "default",
  lastActiveSessionId: null,
  notify: true,
  theme: "dark",
  engines: [{ id: "gemini", name: "Gemini CLI", executable: "", args: [] }],
  engine: "gemini",
  previewUrl: "",
  locale: "zh-CN",
};
const id = () => crypto.randomUUID();
const busy = (session?: Session) =>
  !!session && ["running", "waiting"].includes(session.status);
let persistTimer: ReturnType<typeof setTimeout> | undefined;
let initialization: Promise<void> | undefined;
let subscribed = false;
interface StudioState {
  ready: boolean;
  sessions: Session[];
  activeId: string | null;
  settings: Settings;
  environment: Environment | null;
  error: string;
  notice: string;
  approvals: Approval[];
  logs: Record<string, string>;
  models: string[];
  files: FileEntry[];
  git: GitState;
  file: FileContent | null;
  right: "changes" | "file" | "preview" | null;
  terminal: boolean;
  settingsOpen: boolean;
  setupOpen: boolean;
  paletteOpen: boolean;
  sidebar: "sessions" | "files";
  draft: string;
  checkpoint: string | null;
  changesVersion: number;
  initialize(): Promise<void>;
  receive(event: RunEvent): void;
  newSession(cwd?: string): string;
  selectSession(id: string): void;
  deleteSession(id: string): void;
  forkSession(messageIndex?: number): void;
  renameSession(id: string, title: string): void;
  updateSettings(settings: Partial<Settings>): void;
  updateSession(patch: Partial<Session>): void;
  chooseWorkspace(): Promise<void>;
  refresh(): Promise<void>;
  openFile(file: string): Promise<void>;
  send(text: string, attachments?: Attachment[]): Promise<void>;
  stop(): Promise<void>;
  approve(id: string, optionId: string): Promise<void>;
  removeQueued(index: number): void;
  resumeQueue(): void;
  clear(): void;
  fail(error: unknown): void;
  toast(text: string): void;
}
export const useStudio = create<StudioState>((set, get) => {
  const persist = () => {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = undefined;
      const api = window.studio;
      if (api) api.saveSessions(get().sessions).catch(get().fail);
    }, 180);
  };
  const update = (sessionId: string, fn: (session: Session) => Session) => {
    set((s) => ({
      sessions: s.sessions.map((session) =>
        session.id === sessionId ? fn(session) : session,
      ),
    }));
    persist();
  };
  return {
    ready: false,
    sessions: [],
    activeId: null,
    settings: defaults,
    environment: null,
    error: "",
    notice: "",
    approvals: [],
    logs: {},
    models: ["auto"],
    files: [],
    git: { isRepo: false, branch: "", changes: [] },
    file: null,
    right: null,
    terminal: false,
    settingsOpen: false,
    setupOpen: false,
    paletteOpen: false,
    sidebar: "sessions",
    draft: "",
    checkpoint: null,
    changesVersion: 0,
    initialize: async () => {
      if (initialization) return initialization;
      initialization = (async () => {
        if (!window.studio) {
          set({
            ready: true,
            notice: t("浏览器预览 · 请启动桌面客户端以连接本地 Agent"),
          });
          return;
        }
        try {
          if (!subscribed) {
            window.studio.onEvent((event) => get().receive(event));
            window.studio.onFilesChanged((root) => {
              const active = get().sessions.find(
                (s) => s.id === get().activeId,
              );
              if ((active?.cwd || get().settings.workspaceDir) === root)
                void get().refresh();
            });
            subscribed = true;
          }
          const result = await window.studio.bootstrap();
          const settings = { ...defaults, ...result.settings };
          setLanguage(settings.locale);
          const activeId = result.sessions.some(
            (s) => s.id === settings.lastActiveSessionId,
          )
            ? settings.lastActiveSessionId
            : result.sessions[0]?.id || null;
          set({
            settings,
            sessions: result.sessions,
            activeId,
            environment: result.environment,
            setupOpen:
              !settings.setupCompleted &&
              (!settings.engine || settings.engine === "gemini"),
            ready: true,
          });
          await get().refresh();
        } catch (error) {
          set({ ready: true });
          get().fail(error);
        }
      })();
      return initialization;
    },
    receive: (event) => {
      const session = get().sessions.find((s) => s.id === event.sessionId);
      if (!session || !session.messages.some((m) => m.runId === event.runId))
        return;
      if (
        session.messages.findLast((m) => m.role === "assistant" && m.runId)
          ?.runId !== event.runId
      )
        return;
      if (event.type === "log") {
        set((s) => ({
          logs: {
            ...s.logs,
            [event.runId]: ((s.logs[event.runId] || "") + event.data).slice(
              -50000,
            ),
          },
        }));
        return;
      }
      const modifyMessage = (fn: (message: Message) => Message) =>
        update(event.sessionId, (s) => ({
          ...s,
          updated: Date.now(),
          messages: s.messages.map((m) =>
            m.runId === event.runId && m.role === "assistant" ? fn(m) : m,
          ),
        }));
      if (event.type === "started") {
        modifyMessage((m) => ({ ...m, checkpoint: event.data.checkpoint }));
        if (event.data.skipped)
          get().toast(
            t`已创建检查点；${event.data.skipped} 个大型或二进制文件未纳入快照`,
          );
      }
      if (event.type === "approval") {
        set((s) => ({
          approvals: [
            ...s.approvals.filter((a) => a.id !== event.data.id),
            event.data,
          ],
        }));
        update(event.sessionId, (s) => ({ ...s, status: "waiting" }));
        if (get().settings.notify)
          void window.studio?.notify(t("需要你的授权"), session.title);
      }
      if (event.type === "update") {
        const u = event.data;
        if (u.sessionUpdate === "nexlio_session") {
          update(event.sessionId, (s) => ({
            ...s,
            agentSessionId: u.agentSessionId,
          }));
          if (u.models?.availableModels)
            set((s) => ({
              models: [
                ...new Set([
                  ...s.models,
                  ...u.models.availableModels.map((m: any) => m.modelId),
                ]),
              ],
            }));
        }
        if (
          u.sessionUpdate === "agent_message_chunk" ||
          u.sessionUpdate === "agent_thought_chunk"
        )
          modifyMessage((m) =>
            u.sessionUpdate === "agent_message_chunk"
              ? { ...m, text: m.text + (u.content?.text || "") }
              : {
                  ...m,
                  thinking: (m.thinking || "") + (u.content?.text || ""),
                },
          );
        if (
          u.sessionUpdate === "tool_call" ||
          u.sessionUpdate === "tool_call_update"
        )
          modifyMessage((m) => {
            const old = m.tools.find((t) => t.id === u.toolCallId);
            const tool = {
              ...old,
              id: u.toolCallId,
              title: u.title || old?.title || u.name || t("工具执行"),
              status: u.status || old?.status || "in_progress",
              kind: u.kind || old?.kind,
              input: u.rawInput ?? old?.input,
              output: u.rawOutput ?? old?.output,
              content: u.content ?? old?.content,
            };
            return {
              ...m,
              tools: old
                ? m.tools.map((t) => (t.id === tool.id ? tool : t))
                : [...m.tools, tool],
            };
          });
        if (u.sessionUpdate === "plan")
          update(event.sessionId, (s) => ({ ...s, plan: u.entries }));
        if (u.sessionUpdate === "usage_update")
          modifyMessage((m) => ({
            ...m,
            tokens: u.used ?? u.totalTokens ?? m.tokens,
          }));
        if (u.sessionUpdate === "nexlio_checkpoint_ready") {
          void get().refresh();
          set((s) => ({ changesVersion: s.changesVersion + 1 }));
          let current = get().sessions.find((s) => s.id === event.sessionId);
          if (!current?.queue.length || current.status !== "done")
            current = get().sessions.find(
              (s) =>
                s.cwd === session.cwd &&
                s.status === "idle" &&
                s.queue.length > 0,
            );
          if (
            current?.queue.length &&
            ["done", "idle"].includes(current.status)
          ) {
            const [next, ...rest] = current.queue;
            update(current.id, (s) => ({ ...s, queue: rest }));
            // Queue execution is explicitly tied to its owning session, even when another session is visible.
            void launch(current.id, next.text, next.attachments);
          }
        }
      }
      if (event.type === "done" || event.type === "error") {
        const status =
          event.type === "error" ? "error" : event.data.status || "done";
        update(event.sessionId, (s) => ({
          ...s,
          status,
          messages: s.messages.map((m) =>
            m.runId !== event.runId || m.role !== "assistant"
              ? m
              : {
                  ...m,
                  text:
                    event.type === "error"
                      ? t`${m.text}${m.text ? "\n\n" : ""}执行失败：${event.data.message}`
                      : m.text,
                  duration: Date.now() - m.time,
                  tools: m.tools.map((t) =>
                    ["pending", "in_progress", "awaiting_approval"].includes(
                      t.status,
                    )
                      ? {
                          ...t,
                          status:
                            status === "cancelled"
                              ? "cancelled"
                              : status === "error"
                                ? "failed"
                                : "completed",
                        }
                      : t,
                  ),
                },
          ),
        }));
        set((s) => ({
          approvals: s.approvals.filter(
            (a) => a.sessionId !== event.sessionId || a.runId !== event.runId,
          ),
        }));
        if (get().settings.notify && document.hidden)
          void window.studio?.notify(
            status === "done"
              ? t("任务已完成")
              : status === "cancelled"
                ? t("任务已停止")
                : t("任务执行失败"),
            session.title,
          );
      }
    },
    newSession: (cwd) => {
      const sessionId = id(),
        settings = get().settings;
      const session: Session = {
        id: sessionId,
        title: t("新会话"),
        cwd: cwd || settings.workspaceDir,
        model: settings.selectedModel,
        mode: settings.approvalMode,
        status: "idle",
        created: Date.now(),
        updated: Date.now(),
        messages: [],
        queue: [],
        engine: settings.engine,
      };
      set((s) => ({
        sessions: [session, ...s.sessions],
        activeId: sessionId,
        draft: "",
        file: null,
        checkpoint: null,
        approvals: s.approvals,
      }));
      get().updateSettings({ lastActiveSessionId: sessionId });
      persist();
      void get().refresh();
      return sessionId;
    },
    selectSession: (sessionId) => {
      set({ activeId: sessionId, draft: "", file: null, checkpoint: null });
      get().updateSettings({ lastActiveSessionId: sessionId });
      void get().refresh();
    },
    deleteSession: (sessionId) => {
      if (busy(get().sessions.find((s) => s.id === sessionId))) {
        get().fail(t("请先停止此会话的任务"));
        return;
      }
      const sessions = get().sessions.filter((s) => s.id !== sessionId),
        activeId =
          get().activeId === sessionId
            ? sessions[0]?.id || null
            : get().activeId;
      set({ sessions, activeId });
      get().updateSettings({ lastActiveSessionId: activeId });
      persist();
      void get().refresh();
    },
    forkSession: (messageIndex) => {
      const original = get().sessions.find((s) => s.id === get().activeId);
      if (!original) return;
      const newId = id();
      const messages = original.messages.slice(0, messageIndex).map((m) => ({
        ...m,
        id: id(),
        runId: undefined,
        checkpoint: undefined,
        tools: m.tools.map((t) => ({ ...t })),
      }));
      const fork: Session = {
        ...original,
        id: newId,
        title: original.title + t(" · 分叉"),
        agentSessionId: undefined,
        status: "idle",
        created: Date.now(),
        updated: Date.now(),
        messages,
        queue: [],
        plan: undefined,
      };
      set((s) => ({
        sessions: [fork, ...s.sessions],
        activeId: newId,
        checkpoint: null,
      }));
      get().updateSettings({ lastActiveSessionId: newId });
      persist();
    },
    renameSession: (sessionId, title) => {
      if (title.trim())
        update(sessionId, (s) => ({ ...s, title: title.trim() }));
    },
    updateSettings: (patch) => {
      if (patch.locale) setLanguage(patch.locale);
      set((s) => ({ settings: { ...s.settings, ...patch } }));
      void window.studio?.saveSettings(patch).catch(get().fail);
    },
    updateSession: (patch) => {
      const activeId = get().activeId;
      if (activeId)
        update(activeId, (s) => ({
          ...s,
          ...(patch.engine && patch.engine !== s.engine
            ? { agentSessionId: undefined }
            : {}),
          ...patch,
        }));
    },
    chooseWorkspace: async () => {
      try {
        const root = await window.studio?.chooseDirectory();
        if (root) {
          get().updateSettings({ workspaceDir: root });
          get().newSession(root);
        }
      } catch (error) {
        get().fail(error);
      }
    },
    refresh: async () => {
      const root =
        get().sessions.find((s) => s.id === get().activeId)?.cwd ||
        get().settings.workspaceDir;
      if (!root || !window.studio) return;
      try {
        const [files, git] = await Promise.all([
          window.studio.listFiles(root),
          window.studio.git(root),
        ]);
        const currentRoot =
          get().sessions.find((s) => s.id === get().activeId)?.cwd ||
          get().settings.workspaceDir;
        if (currentRoot === root)
          set((s) => ({ files, git, changesVersion: s.changesVersion + 1 }));
      } catch (error) {
        get().fail(error);
      }
    },
    openFile: async (file) => {
      const root =
        get().sessions.find((s) => s.id === get().activeId)?.cwd ||
        get().settings.workspaceDir;
      try {
        const data = await window.studio?.readFile(root, file);
        if (data) set({ file: data, right: "file" });
      } catch (error) {
        get().fail(error);
      }
    },
    send: async (text, attachments = []) => {
      if (!text.trim() && !attachments.length) return;
      if (!window.studio) {
        get().fail(
          t("请启动 Nexlio 桌面客户端，本地 Agent 功能不能在浏览器中执行"),
        );
        return;
      }
      const sessionId = get().activeId || get().newSession();
      const session = get().sessions.find((s) => s.id === sessionId)!;
      if (
        busy(session) ||
        get().sessions.some(
          (s) => s.id !== sessionId && s.cwd === session.cwd && busy(s),
        )
      ) {
        update(sessionId, (s) => ({
          ...s,
          queue: [...s.queue, { text, attachments }],
        }));
        get().toast(t("已加入此会话的消息队列"));
        return;
      }
      await launch(sessionId, text, attachments);
    },
    stop: async () => {
      const session = get().sessions.find((s) => s.id === get().activeId);
      if (!session) return;
      const runId = session.messages.findLast(
        (m) => m.role === "assistant" && m.runId,
      )?.runId;
      if (runId)
        try {
          await window.studio?.cancel(session.id, runId);
        } catch (error) {
          get().fail(error);
        }
    },
    approve: async (approvalId, optionId) => {
      const approval = get().approvals.find((a) => a.id === approvalId);
      try {
        await window.studio?.approve(approvalId, optionId);
        set((s) => ({
          approvals: s.approvals.filter((a) => a.id !== approvalId),
        }));
        if (approval)
          update(approval.sessionId, (s) => ({ ...s, status: "running" }));
      } catch (error) {
        get().fail(error);
      }
    },
    removeQueued: (index) => {
      const activeId = get().activeId;
      if (activeId)
        update(activeId, (s) => ({
          ...s,
          queue: s.queue.filter((_, i) => i !== index),
        }));
    },
    resumeQueue: () => {
      const session = get().sessions.find((s) => s.id === get().activeId);
      if (!session || busy(session) || !session.queue.length) return;
      const [next, ...rest] = session.queue;
      update(session.id, (s) => ({ ...s, queue: rest }));
      void launch(session.id, next.text, next.attachments);
    },
    clear: () => {
      const activeId = get().activeId;
      if (activeId && !busy(get().sessions.find((s) => s.id === activeId)))
        update(activeId, (s) => ({
          ...s,
          messages: [],
          agentSessionId: undefined,
          plan: undefined,
          queue: [],
          status: "idle",
        }));
    },
    fail: (error) =>
      set({ error: error instanceof Error ? error.message : String(error) }),
    toast: (notice) => {
      set({ notice });
      setTimeout(() => {
        if (get().notice === notice) set({ notice: "" });
      }, 5000);
    },
  };
  async function launch(
    sessionId: string,
    text: string,
    attachments: Attachment[],
  ) {
    const original = get().sessions.find((s) => s.id === sessionId);
    if (!original || !window.studio) return;
    const runId = id(),
      now = Date.now();
    const history =
      !original.agentSessionId && original.messages.length
        ? t("以下是本会话已有的对话，作为上下文继续：\n") +
          original.messages
            .filter((m) => m.role !== "system")
            .map((m) => `${m.role}: ${m.text}`)
            .join("\n\n") +
          t("\n\n当前请求：\n")
        : "";
    if (history.length > 500000) {
      get().fail(t("历史上下文过长，请创建新会话并附上必要摘要"));
      return;
    }
    update(sessionId, (s) => ({
      ...s,
      title: s.messages.length
        ? s.title
        : text.slice(0, 32) || attachments[0]?.name || t("附件分析"),
      status: "running",
      updated: now,
      messages: [
        ...s.messages,
        { id: id(), role: "user", text, attachments, time: now, tools: [] },
        { id: id(), role: "assistant", text: "", time: now, tools: [], runId },
      ],
    }));
    try {
      await window.studio.run(original, runId, history + text, attachments);
    } catch (error) {
      get().receive({
        sessionId,
        runId,
        type: "error",
        data: {
          message: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }
});

export const activeSession = (state: StudioState) =>
  state.sessions.find((s) => s.id === state.activeId);
export const isBusy = busy;
export const modeLabels: Record<Mode, string> = {
  default: "逐项确认",
  auto_edit: "自动编辑",
  plan: "只读规划",
  yolo: "完全自动",
};
