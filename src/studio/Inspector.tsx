import { t } from "./i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { diffLines } from "diff";
import {
  GitCompareArrows,
  FileCode2,
  Globe,
  X,
  RefreshCw,
  Check,
  RotateCcw,
  Save,
  GitCommitHorizontal,
  GitBranch,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { useStudio, activeSession, isBusy } from "./store";
import { basename, editorDrafts } from "./utils";
import type { Change } from "./types";

function FileEditor() {
  const state = useStudio(),
    file = state.file,
    session = activeSession(state),
    root = session?.cwd || state.settings.workspaceDir;
  const [text, setText] = useState(() =>
      file ? (editorDrafts.get(file.path)?.text ?? file.text) : "",
    ),
    [saving, setSaving] = useState(false);
  const dirty = !!file && text !== file.text;
  const save = useCallback(async () => {
    if (!file || !window.studio || saving) return;
    setSaving(true);
    try {
      const saved = await window.studio.writeFile(
        root,
        file.path,
        text,
        editorDrafts.get(file.path)?.version || file.version,
      );
      editorDrafts.delete(file.path);
      useStudio.setState({ file: saved });
      useStudio.getState().toast(t("文件已保存"));
      await useStudio.getState().refresh();
    } catch (error) {
      useStudio.getState().fail(error);
    } finally {
      setSaving(false);
    }
  }, [file, root, text, saving]);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [save]);
  if (!file)
    return (
      <div className="inspector-empty">
        <FileCode2 size={32} />
        <h3>{t("打开项目文件")}</h3>
        <p>
          {t("在左侧文件树中选择文件，")}
          <br />
          {t("查看内容或直接编辑。")}
        </p>
        <button
          className="subtle-btn"
          onClick={() => useStudio.setState({ sidebar: "files" })}
        >
          {t("浏览项目文件")}
        </button>
      </div>
    );
  return (
    <div className="file-editor">
      <div className="inspector-toolbar">
        <span title={file.path}>
          {basename(file.path)}
          {dirty && <i className="unsaved-dot" />}
        </span>
        <button
          className="subtle-btn"
          disabled={!dirty || saving}
          onClick={() => void save()}
        >
          <Save size={13} />
          {saving ? t("保存中") : t("保存")}
        </button>
      </div>
      <div className="editor-path" title={file.path}>
        {file.path.replace(root, "").replace(/^[\\/]/, "")}
      </div>
      <div className="editor-container">
        <textarea
          spellCheck={false}
          aria-label={t("文件编辑器")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value === file.text) editorDrafts.delete(file.path);
            else
              editorDrafts.set(file.path, {
                text: e.target.value,
                version: editorDrafts.get(file.path)?.version || file.version,
              });
          }}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const node = e.currentTarget,
                start = node.selectionStart,
                end = node.selectionEnd,
                next = text.slice(0, start) + "  " + text.slice(end);
              setText(next);
              editorDrafts.set(file.path, {
                text: next,
                version: editorDrafts.get(file.path)?.version || file.version,
              });
              requestAnimationFrame(() => {
                node.selectionStart = node.selectionEnd = start + 2;
              });
            }
          }}
        />
      </div>
      <footer className="editor-status">
        <span>
          UTF-8 · {text.split("\n").length}
          {t("行")}
        </span>
        <span>{dirty ? t("有未保存修改 · Ctrl S 保存") : t("已保存")} </span>
      </footer>
    </div>
  );
}
function Changes() {
  const state = useStudio(),
    session = activeSession(state),
    root = session?.cwd || state.settings.workspaceDir;
  const [snapshotChanges, setSnapshotChanges] = useState<{
      id: string;
      items: Change[];
    } | null>(null),
    [selection, setSelected] = useState(""),
    [diffResult, setDiffResult] = useState<{
      key: string;
      data: { original: string; modified: string };
    } | null>(null),
    [pending, setPending] = useState(false);
  const checkpoint = state.checkpoint;
  const changes = checkpoint
    ? snapshotChanges?.id === checkpoint
      ? snapshotChanges.items
      : []
    : state.git.changes;
  const selected = changes.some((item) => item.path === selection)
    ? selection
    : changes[0]?.path || "";
  const diffKey = JSON.stringify([
    root,
    checkpoint,
    selected,
    state.changesVersion,
  ]);
  const diff = diffResult?.key === diffKey ? diffResult.data : null;
  useEffect(() => {
    let alive = true;
    if (checkpoint && window.studio)
      window.studio
        .checkpointDiff(root, checkpoint)
        .then((items) => {
          if (alive) {
            setSnapshotChanges({ id: checkpoint, items });
          }
        })
        .catch(state.fail);
    return () => {
      alive = false;
    };
  }, [root, checkpoint, state.changesVersion, state.fail]);
  useEffect(() => {
    let alive = true;
    if (selected && window.studio)
      (checkpoint
        ? window.studio.checkpointFile(root, checkpoint, selected)
        : window.studio.diff(root, selected)
      )
        .then((data) => {
          if (alive) setDiffResult({ key: diffKey, data });
        })
        .catch(state.fail);
    return () => {
      alive = false;
    };
  }, [selected, root, checkpoint, diffKey, state.fail]);
  const lines = useMemo(() => {
    let old = 0,
      next = 0;
    const result: { text: string; type: string; old: string; next: string }[] =
      [];
    if (diff)
      for (const chunk of diffLines(diff.original, diff.modified)) {
        for (const line of chunk.value.replace(/\n$/, "").split("\n")) {
          if (!chunk.added) old++;
          if (!chunk.removed) next++;
          result.push({
            text: line,
            type: chunk.added ? "add" : chunk.removed ? "remove" : "same",
            old: chunk.added ? "" : String(old),
            next: chunk.removed ? "" : String(next),
          });
        }
      }
    return result;
  }, [diff]);
  const act = async (
    action: "stage" | "unstage" | "revert" | "commit" | "branch",
    value = selected,
  ) => {
    if (!window.studio) return;
    setPending(true);
    try {
      const output = await window.studio.gitAction(root, action, value);
      state.toast(output.trim() || t("操作完成"));
      await state.refresh();
    } catch (error) {
      state.fail(error);
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="changes-panel">
      <div className="inspector-toolbar">
        <select
          aria-label={t("变更来源")}
          value={checkpoint || "git"}
          onChange={(e) =>
            useStudio.setState({
              checkpoint: e.target.value === "git" ? null : e.target.value,
            })
          }
        >
          <option value="git">{t("Git 工作区变更")}</option>
          {session?.messages
            .filter((m) => m.checkpoint)
            .map((m, i) => (
              <option value={m.checkpoint} key={m.id}>
                {t("第")}
                {i + 1}
                {t("轮执行变更")}
              </option>
            ))}
        </select>
        <button
          className="icon-btn"
          title={t("刷新变更")}
          onClick={() => void state.refresh()}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {checkpoint ? (
        <div className="checkpoint-banner">
          <span>
            <RotateCcw size={13} />
            {t("执行前检查点")}
          </span>
          <button
            className="subtle-btn"
            disabled={isBusy(session) || pending || !changes.length}
            onClick={async () => {
              if (!window.studio) return;
              setPending(true);
              try {
                if (await window.studio.restore(root, checkpoint)) {
                  state.updateSession({ agentSessionId: undefined });
                  state.toast(t("检查点已恢复"));
                  await state.refresh();
                }
              } catch (error) {
                state.fail(error);
              } finally {
                setPending(false);
              }
            }}
          >
            {t("恢复本轮修改")}
          </button>
        </div>
      ) : state.git.isRepo ? (
        <div className="git-actions">
          <span>
            <GitBranch size={13} />
            {state.git.branch}
          </span>
          <button
            title={t("创建并切换分支")}
            className="icon-btn"
            disabled={isBusy(session) || pending}
            onClick={() => {
              const value = prompt(t("新分支名称"));
              if (value) void act("branch", value);
            }}
          >
            <GitBranch size={14} />
          </button>
          <button
            className="subtle-btn"
            disabled={isBusy(session) || pending}
            onClick={() => {
              const value = prompt(t("提交已暂存的变更，提交说明："));
              if (value) void act("commit", value);
            }}
          >
            <GitCommitHorizontal size={13} />
            {t("提交")}
          </button>
        </div>
      ) : (
        <div className="info-banner">
          <AlertCircle size={15} />
          {t("此目录不是 Git 仓库。任务结束后可查看每轮检查点的文本变更。")}
        </div>
      )}
      {!!changes.length && (
        <div className="change-files">
          {changes.map((file) => (
            <button
              className={selected === file.path ? "selected" : ""}
              key={file.path}
              onClick={() => setSelected(file.path)}
            >
              <FileCode2 size={13} />
              <span>{file.path}</span>
              <b className={file.status.includes("D") ? "deleted" : ""}>
                {file.status.trim()}
              </b>
            </button>
          ))}
        </div>
      )}
      {selected && !checkpoint && (
        <div className="diff-actions">
          <span title={selected}>{basename(selected)}</span>
          <button
            className="subtle-btn"
            disabled={pending || isBusy(session)}
            onClick={() => void act("stage")}
          >
            <Check size={12} />
            {t("暂存")}
          </button>
          <button
            className="icon-btn"
            title={t("取消暂存")}
            disabled={pending || isBusy(session)}
            onClick={() => void act("unstage")}
          >
            <X size={13} />
          </button>
          <button
            className="icon-btn"
            title={t("撤销未暂存修改")}
            disabled={pending || isBusy(session)}
            onClick={() => void act("revert")}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      )}
      {diff ? (
        <div className="diff-lines" aria-label={t("代码变更")}>
          <div className="diff-stat">
            <span className="added">
              +{lines.filter((l) => l.type === "add").length}
            </span>
            <span className="removed">
              −{lines.filter((l) => l.type === "remove").length}
            </span>
            <span>
              {t("与")}
              {checkpoint ? t("执行前快照") : "HEAD"}
              {t("对比")}
            </span>
          </div>
          {lines.map((line, i) => (
            <div className={`diff-line ${line.type}`} key={i}>
              <span>{line.old}</span>
              <span>{line.next}</span>
              <b>
                {line.type === "add" ? "+" : line.type === "remove" ? "−" : " "}
              </b>
              <code>{line.text || " "}</code>
            </div>
          ))}
        </div>
      ) : !changes.length ? (
        <div className="inspector-empty">
          <GitCompareArrows size={32} />
          <h3>{t("工作区很整洁")}</h3>
          <p>
            {t("文件变更将在这里显示。")}
            <br />
            {t("你可以审查、暂存或恢复修改。")}
          </p>
        </div>
      ) : (
        <div className="empty-small">{t("正在加载文件差异…")}</div>
      )}
    </div>
  );
}
function Preview() {
  const state = useStudio(),
    [value, setValue] = useState(state.settings.previewUrl),
    [url, setUrl] = useState(state.settings.previewUrl),
    [key, setKey] = useState(0);
  const open = () => {
    try {
      const parsed = new URL(value);
      if (!["http:", "https:"].includes(parsed.protocol))
        throw new Error(t("仅支持 HTTP/HTTPS 地址"));
      setUrl(parsed.href);
      state.updateSettings({ previewUrl: parsed.href });
    } catch {
      state.fail(t("请输入完整的 http://localhost:端口 或 HTTPS 地址"));
    }
  };
  return (
    <div className="preview-panel">
      <form
        className="preview-address"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <Globe size={14} />
        <input
          aria-label={t("应用预览地址")}
          placeholder="http://localhost:3000"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className="icon-btn" type="submit" title={t("打开预览")}>
          <ExternalLink size={14} />
        </button>
        <button
          className="icon-btn"
          type="button"
          title={t("刷新预览")}
          onClick={() => setKey(key + 1)}
        >
          <RefreshCw size={14} />
        </button>
      </form>
      {url ? (
        <>
          <div className="preview-note">
            {t("隔离预览 · 页面可能因站点限制无法嵌入")}
          </div>
          <iframe
            key={key + url}
            title={t("应用预览")}
            src={url}
            sandbox="allow-scripts allow-forms allow-same-origin"
            referrerPolicy="no-referrer"
          />
        </>
      ) : (
        <div className="inspector-empty">
          <Globe size={32} />
          <h3>{t("看看你的构建成果")}</h3>
          <p>
            {t("在终端启动项目，")}
            <br />
            {t("填入开发服务器地址即可预览。")}
          </p>
        </div>
      )}
    </div>
  );
}
export function Inspector() {
  const state = useStudio();
  return (
    <aside className="inspector">
      <header>
        <div>
          {(
            [
              {
                id: "changes",
                icon: <GitCompareArrows size={14} />,
                title: t("变更"),
              },
              { id: "file", icon: <FileCode2 size={14} />, title: t("文件") },
              { id: "preview", icon: <Globe size={14} />, title: t("预览") },
            ] as const
          ).map((tab) => (
            <button
              className={state.right === tab.id ? "selected" : ""}
              key={tab.id}
              onClick={() => useStudio.setState({ right: tab.id })}
            >
              {tab.icon}
              {tab.title}
            </button>
          ))}
        </div>
        <button
          className="icon-btn"
          aria-label={t("关闭工作面板")}
          onClick={() => useStudio.setState({ right: null })}
        >
          <X size={15} />
        </button>
      </header>
      {state.right === "file" ? (
        <FileEditor
          key={(state.file?.path || "") + (state.file?.version || "")}
        />
      ) : state.right === "preview" ? (
        <Preview />
      ) : (
        <Changes />
      )}
    </aside>
  );
}
