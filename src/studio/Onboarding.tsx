import { useState } from "react";
import {
  Sparkles,
  CheckCircle2,
  ArrowRight,
  LoaderCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import { useStudio } from "./store";

export function Onboarding() {
  const state = useStudio(),
    en = state.settings.locale === "en-US";
  const [busy, setBusy] = useState(false),
    [connected, setConnected] = useState(false),
    [error, setError] = useState(""),
    [version, setVersion] = useState(state.environment?.cli || "");
  const text = (zh: string, enText: string) => (en ? enText : zh);
  const connect = async (login: boolean) => {
    if (!window.studio || busy) return;
    setBusy(true);
    setError("");
    setConnected(false);
    try {
      const result = await window.studio.setupConnect(login);
      setConnected(result.connected);
      setVersion(result.version);
      if (!result.connected)
        setError(
          result.error ||
            text(
              "未能连接，请重试或检查网络。",
              "Could not connect. Check your network and try again.",
            ),
        );
      if (result.version)
        useStudio.setState((s) => ({
          environment: s.environment
            ? { ...s.environment, cli: result.version }
            : null,
        }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop onboarding-backdrop">
      <section
        className="onboarding"
        role="dialog"
        aria-modal="true"
        aria-label={text("连接 Gemini CLI", "Connect Gemini CLI")}
      >
        <header>
          <span>NEXLIO STUDIO</span>
          <button
            className="icon-btn"
            title={text("稍后设置", "Set up later")}
            onClick={async () => {
              if (busy) await window.studio?.setupCancel();
              useStudio.setState({ setupOpen: false });
            }}
          >
            <X size={17} />
          </button>
        </header>
        <div className="welcome-logo">
          <Sparkles size={30} />
        </div>
        <h1>
          {text("登录你的账号，即刻开始。", "Your account. Your workspace.")}
        </h1>
        <p>
          {text(
            "无需安装 Node.js，无需输入命令。",
            "No Node.js installation. No commands to type.",
          )}
          <br />
          {text(
            "官方 Gemini CLI 已随应用准备就绪。",
            "The official Gemini CLI is included with the app.",
          )}
        </p>
        <div className="setup-steps">
          <div>
            <CheckCircle2 size={18} />
            <span>
              <strong>{text("运行环境已准备", "Runtime included")}</strong>
              <small>Gemini CLI {version || "0.71.1"}</small>
            </span>
          </div>
          <div className={connected ? "complete" : ""}>
            {connected ? (
              <CheckCircle2 size={18} />
            ) : (
              <span className="setup-number">2</span>
            )}
            <span>
              <strong>
                {text(
                  "使用自己的 Google 账号登录",
                  "Sign in with your Google account",
                )}
              </strong>
              <small>
                {text(
                  "由官方 CLI 在浏览器中完成授权",
                  "The official CLI handles authorization in your browser",
                )}
              </small>
            </span>
          </div>
          <div className={connected ? "complete" : ""}>
            {connected ? (
              <CheckCircle2 size={18} />
            ) : (
              <span className="setup-number">3</span>
            )}
            <span>
              <strong>
                {text(
                  "选择项目，开始构建",
                  "Open a project and start building",
                )}
              </strong>
              <small>
                {text(
                  "各自授权，各自使用自己的额度",
                  "Use your own account and available quota",
                )}
              </small>
            </span>
          </div>
        </div>
        {error && (
          <div className="setup-error" role="alert">
            {error}
            <small>
              {text(
                "公司/学校账号可能需要 Google Cloud 项目配置；请按官方 CLI 提示完成。",
                "Work or school accounts may require a Google Cloud project. Follow the official CLI instructions.",
              )}
            </small>
          </div>
        )}
        {busy ? (
          <div className="setup-working">
            <LoaderCircle size={17} className="spin" />
            {text(
              "请在浏览器完成授权，正在验证连接…",
              "Complete browser authorization. Verifying connection…",
            )}
            <button
              className="subtle-btn"
              onClick={() => void window.studio?.setupCancel()}
            >
              {text("取消", "Cancel")}
            </button>
          </div>
        ) : connected ? (
          <button
            className="primary-btn setup-primary"
            onClick={() => {
              state.updateSettings({ setupCompleted: true });
              useStudio.setState({ setupOpen: false });
              void state.chooseWorkspace();
            }}
          >
            {text("选择项目并开始", "Choose a project")}
            <ArrowRight size={17} />
          </button>
        ) : (
          <>
            <button
              className="primary-btn setup-primary"
              onClick={() => void connect(true)}
            >
              {text("使用 Google 登录", "Sign in with Google")}
              <ArrowRight size={17} />
            </button>
            <button
              className="setup-existing"
              onClick={() => void connect(false)}
            >
              {text(
                "已经登录过？验证已有连接",
                "Already signed in? Verify your connection",
              )}
            </button>
          </>
        )}
        <footer>
          <ShieldCheck size={13} />
          {text(
            "登录凭据保存在你自己的电脑，应用不附带共享账号或密钥。",
            "Credentials stay on your computer. No shared accounts or keys are included.",
          )}
        </footer>
      </section>
    </div>
  );
}
