import "./register.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const saved = [],
  runs = [],
  settings = [];
let listener;
const message = (text, runId) => ({
  id: crypto.randomUUID(),
  role: "assistant",
  text,
  runId,
  time: Date.now(),
  tools: [],
});
const session = (id, messages = []) => ({
  id,
  title: id,
  cwd: "/test/" + id,
  model: "auto",
  mode: "default",
  status: "idle",
  created: 1,
  updated: 1,
  messages,
  queue: [],
});
globalThis.document = { hidden: false };
globalThis.window = {
  studio: {
    bootstrap: async () => ({
      settings: {
        workspaceDir: "/test/A",
        lastActiveSessionId: "A",
        notify: false,
      },
      sessions: [session("A", [message("retained history")])],
      environment: { cli: "test" },
    }),
    onEvent: (cb) => {
      listener = cb;
    },
    onFilesChanged: () => {},
    listFiles: async () => [],
    git: async () => ({ isRepo: false, branch: "", changes: [] }),
    saveSessions: async (data) => {
      saved.push(structuredClone(data));
    },
    saveSettings: async (data) => {
      settings.push(data);
    },
    run: async (...args) => {
      runs.push(args);
    },
    cancel: async () => {},
  },
};
const { useStudio: store } = await import("../src/studio/store.ts");
await store.getState().initialize();
test("startup restores the selected session and its transcript together", () => {
  assert.equal(store.getState().activeId, "A");
  assert.equal(
    store.getState().sessions[0].messages[0].text,
    "retained history",
  );
});
test("new session does not mutate or erase previous messages", async () => {
  store.getState().newSession("/test/new");
  assert.equal(
    store.getState().sessions.find((s) => s.id === "A").messages[0].text,
    "retained history",
  );
  await delay(220);
  assert.equal(
    saved.at(-1).find((s) => s.id === "A").messages[0].text,
    "retained history",
  );
});
test("background output and completion stay with their source session", () => {
  store.setState({
    sessions: [
      { ...session("A", [message("A:", "run-a")]), status: "running" },
      session("B", [message("B:")]),
    ],
    activeId: "B",
  });
  listener({
    sessionId: "A",
    runId: "run-a",
    type: "update",
    data: {
      sessionUpdate: "agent_message_chunk",
      content: { text: "finished" },
    },
  });
  listener({
    sessionId: "A",
    runId: "run-a",
    type: "done",
    data: { status: "done" },
  });
  assert.equal(
    store.getState().sessions.find((s) => s.id === "A").messages[0].text,
    "A:finished",
  );
  assert.equal(
    store.getState().sessions.find((s) => s.id === "B").messages[0].text,
    "B:",
  );
  assert.equal(store.getState().activeId, "B");
});
test("errors and cancellation remain distinct from success", () => {
  store.setState({
    sessions: [session("A", [message("", "run-e")])],
    activeId: "A",
  });
  listener({
    sessionId: "A",
    runId: "run-e",
    type: "error",
    data: { message: "failed to authenticate" },
  });
  assert.equal(store.getState().sessions[0].status, "error");
  assert.match(
    store.getState().sessions[0].messages[0].text,
    /failed to authenticate/,
  );
  listener({
    sessionId: "A",
    runId: "run-e",
    type: "done",
    data: { status: "cancelled" },
  });
  assert.equal(store.getState().sessions[0].status, "cancelled");
});
test("queue is dispatched to its owner while another session is visible", async () => {
  store.setState({
    sessions: [
      { ...session("A", [message("answer", "run-q")]), status: "running" },
      session("B"),
    ],
    activeId: "A",
  });
  await store.getState().send("queued instruction");
  assert.equal(store.getState().sessions[0].queue.length, 1);
  store.getState().selectSession("B");
  listener({
    sessionId: "A",
    runId: "run-q",
    type: "done",
    data: { status: "done" },
  });
  listener({
    sessionId: "A",
    runId: "run-q",
    type: "update",
    data: { sessionUpdate: "nexlio_checkpoint_ready" },
  });
  assert.equal(runs.at(-1)[0].id, "A");
  assert.match(runs.at(-1)[2], /queued instruction/);
  assert.equal(store.getState().activeId, "B");
});
test("settings are used by the actual run and preserve session directories", async () => {
  store.setState({ sessions: [session("C")], activeId: "C" });
  store
    .getState()
    .updateSettings({
      approvalMode: "plan",
      workspaceDir: "/test/new-default",
    });
  store.getState().updateSession({ mode: "plan" });
  await store.getState().send("read only");
  assert.equal(runs.at(-1)[0].mode, "plan");
  assert.equal(runs.at(-1)[0].cwd, "/test/C");
});
after(async () => {
  await delay(220);
});
