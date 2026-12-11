export type Mode = "default" | "auto_edit" | "plan" | "yolo";
export type Status =
  "idle" | "running" | "waiting" | "done" | "error" | "cancelled";
export interface Tool {
  id: string;
  title: string;
  kind?: string;
  status: string;
  input?: unknown;
  output?: unknown;
  content?: any[];
}
export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  thinking?: string;
  tools: Tool[];
  time: number;
  runId?: string;
  checkpoint?: string;
  attachments?: Attachment[];
  duration?: number;
  tokens?: number;
}
export interface Attachment {
  id: string;
  name: string;
  path?: string;
  text?: string;
  data?: string;
  mimeType?: string;
}
export interface Session {
  id: string;
  title: string;
  cwd: string;
  model: string;
  mode: Mode;
  status: Status;
  updated: number;
  created: number;
  messages: Message[];
  queue: { text: string; attachments: Attachment[] }[];
  plan?: { content: string; status: string; priority?: string }[];
  agentSessionId?: string;
  engine?: string;
  worktree?: boolean;
}
export interface Engine {
  id: string;
  name: string;
  executable: string;
  args: string[];
}
export interface Settings {
  setupCompleted?: boolean;
  workspaceDir: string;
  selectedModel: string;
  approvalMode: Mode;
  lastActiveSessionId: string | null;
  notify: boolean;
  theme: "dark" | "light";
  engines: Engine[];
  engine: string;
  previewUrl: string;
  locale: "zh-CN" | "en-US";
}
export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}
export interface Approval {
  id: string;
  sessionId: string;
  runId: string;
  title: string;
  detail: unknown;
  options: { optionId: string; name: string; kind: string }[];
}
export interface RunEvent {
  sessionId: string;
  runId: string;
  type: "started" | "update" | "approval" | "done" | "error" | "log";
  data: any;
}
export interface Change {
  path: string;
  status: string;
}
export interface GitState {
  isRepo: boolean;
  branch: string;
  changes: Change[];
}
export interface FileContent {
  path: string;
  text: string;
  version: string;
}
export interface Environment {
  cli: string;
  node: string;
  electron: string;
  platform: string;
  git: string;
  error?: string;
}
export interface StudioAPI {
  setupConnect(
    login: boolean,
  ): Promise<{
    installed: boolean;
    connected: boolean;
    version: string;
    error?: string;
  }>;
  setupCancel(): Promise<void>;
  bootstrap(): Promise<{
    settings: Partial<Settings>;
    sessions: Session[];
    environment: Environment;
  }>;
  saveSettings(settings: Partial<Settings>): Promise<void>;
  saveSessions(sessions: Session[]): Promise<void>;
  chooseDirectory(): Promise<string | null>;
  listFiles(root: string, dir?: string): Promise<FileEntry[]>;
  searchFiles(root: string, query: string): Promise<FileEntry[]>;
  readFile(root: string, file: string): Promise<FileContent>;
  writeFile(
    root: string,
    file: string,
    text: string,
    version: string,
  ): Promise<FileContent>;
  run(
    session: Session,
    runId: string,
    prompt: string,
    attachments: Attachment[],
  ): Promise<void>;
  cancel(sessionId: string, runId: string): Promise<void>;
  approve(id: string, optionId: string): Promise<void>;
  onEvent(cb: (event: RunEvent) => void): () => void;
  onFilesChanged(cb: (root: string) => void): () => void;
  git(root: string): Promise<GitState>;
  diff(
    root: string,
    file: string,
  ): Promise<{ original: string; modified: string }>;
  gitAction(
    root: string,
    action: "stage" | "unstage" | "revert" | "commit" | "branch",
    value: string,
  ): Promise<string>;
  worktree(root: string, name: string): Promise<string>;
  restore(root: string, checkpoint: string): Promise<boolean>;
  checkpointDiff(root: string, checkpoint: string): Promise<Change[]>;
  checkpointFile(
    root: string,
    checkpoint: string,
    file: string,
  ): Promise<{ original: string; modified: string }>;
  exportSession(session: Session): Promise<boolean>;
  configuration(root: string): Promise<{
    settings: string;
    rules: string;
    skills: { name: string; path: string }[];
  }>;
  saveConfiguration(
    root: string,
    settings: string,
    rules: string,
  ): Promise<void>;
  models(root: string): Promise<string[]>;
  terminalOpen(root: string): Promise<{ id: string; history: string }>;
  terminalWrite(id: string, data: string): void;
  terminalResize(id: string, cols: number, rows: number): void;
  terminalClose(id: string): Promise<void>;
  onTerminal(cb: (event: { id: string; data: string }) => void): () => void;
  notify(title: string, body: string): Promise<void>;
}
declare global {
  interface Window {
    studio?: StudioAPI;
  }
}
