import { t } from "./i18n";
import { marked } from "marked";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import { useStudio } from "./store";
import "highlight.js/styles/github-dark.css";

const renderer = new marked.Renderer();
renderer.code = ({ text, lang }) => {
  const language = lang && hljs.getLanguage(lang) ? lang : "plaintext";
  const code = hljs.getLanguage(language)
    ? hljs.highlight(text, { language }).value
    : text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return t`<div class="code-box"><div class="code-label"><span>${language}</span><button type="button" data-copy-code>复制代码</button></div><pre><code class="hljs">${code}</code></pre></div>`;
};
marked.use({ renderer, gfm: true, breaks: true });
export function Markdown({ text }: { text: string }) {
  useStudio((state) => state.settings.locale);
  const html = DOMPurify.sanitize(marked.parse(text, { async: false }), {
    FORBID_TAGS: ["style", "form", "input", "iframe"],
    ADD_TAGS: ["button"],
    ADD_ATTR: ["data-copy-code"],
    FORBID_ATTR: ["style", "srcset"],
  });
  return (
    <div
      className="markdown"
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("[data-copy-code]")) {
          const code = target
            .closest(".code-box")
            ?.querySelector("code")?.textContent;
          if (code !== undefined)
            navigator.clipboard
              .writeText(code)
              .then(() => useStudio.getState().toast(t("代码已复制")))
              .catch(useStudio.getState().fail);
        }
        if (target.closest("a")) event.preventDefault();
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
