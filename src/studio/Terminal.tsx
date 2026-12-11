import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { X, TerminalSquare, RotateCcw } from "lucide-react";
import { useStudio, activeSession } from "./store";
import { basename } from "./utils";
import "@xterm/xterm/css/xterm.css";

export default function Terminal() {
  const state = useStudio(),
    root = activeSession(state)?.cwd || state.settings.workspaceDir,
    host = useRef<HTMLDivElement>(null),
    [restart, setRestart] = useState(0),
    terminalId = useRef("");
  useEffect(() => {
    if (!host.current) return;
    const term = new XTerminal({
      fontSize: 12,
      fontFamily: "Cascadia Code, Consolas, monospace",
      cursorBlink: true,
      scrollback: 5000,
      theme: {
        background: "#0d1017",
        foreground: "#c7cbd7",
        cursor: "#a78bfa",
        selectionBackground: "#53457277",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    fit.fit();
    let alive = true,
      currentId = "",
      buffer: { id: string; data: string }[] = [];
    const api = window.studio;
    const off = api?.onTerminal((event) => {
      if (!alive) return;
      if (!currentId) buffer.push(event);
      else if (event.id === currentId) term.write(event.data);
    });
    if (api && root)
      api
        .terminalOpen(root)
        .then((result) => {
          if (!alive) return;
          currentId = result.id;
          terminalId.current = result.id;
          term.write(result.history);
          buffer = buffer.filter((e) => e.id === currentId);
          for (const item of buffer)
            if (!result.history.endsWith(item.data)) term.write(item.data);
          buffer = [];
          fit.fit();
          api.terminalResize(currentId, term.cols, term.rows);
        })
        .catch((error) => term.writeln(String(error)));
    else term.writeln(t("请在桌面客户端中打开工作区以使用终端。"));
    const input = term.onData((data) => {
      if (currentId) api?.terminalWrite(currentId, data);
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
      if (currentId) api?.terminalResize(currentId, term.cols, term.rows);
    });
    observer.observe(host.current);
    return () => {
      alive = false;
      off?.();
      input.dispose();
      observer.disconnect();
      term.dispose();
    };
  }, [root, restart]);
  return (
    <section className="terminal-panel">
      <header>
        <span>
          <TerminalSquare size={14} />
          {t("终端")}
          <small>{basename(root)}</small>
        </span>
        <code title={root}>{root}</code>
        <div>
          <button
            className="icon-btn"
            title={t("重启当前终端")}
            onClick={async () => {
              try {
                if (terminalId.current)
                  await window.studio?.terminalClose(terminalId.current);
                setRestart(restart + 1);
              } catch (error) {
                state.fail(error);
              }
            }}
          >
            <RotateCcw size={13} />
          </button>
          <button
            className="icon-btn"
            aria-label={t("关闭终端面板")}
            onClick={() => useStudio.setState({ terminal: false })}
          >
            <X size={15} />
          </button>
        </div>
      </header>
      <div ref={host} className="terminal-host" />
    </section>
  );
}
