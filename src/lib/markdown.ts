import MarkdownIt from "markdown-it";
import anchor from "markdown-it-anchor";
import taskLists from "markdown-it-task-lists";
import hljs from "highlight.js/lib/common";
import DOMPurify from "dompurify";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** `[[target]]` / `[[target|alias]]` wiki links, rendered as `<a data-wikilink>`. */
function wikiLinks(md: InstanceType<typeof MarkdownIt>) {
  md.inline.ruler.before("link", "wikilink", (state, silent) => {
    const { src, pos } = state;
    if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
    const end = src.indexOf("]]", pos + 2);
    if (end < 0) return false;
    const inner = src.slice(pos + 2, end);
    if (!inner.trim() || /[\n[\]]/.test(inner)) return false;

    if (!silent) {
      const bar = inner.indexOf("|");
      const target = (bar >= 0 ? inner.slice(0, bar) : inner).trim();
      const label = (bar >= 0 ? inner.slice(bar + 1) : inner).trim() || target;
      const open = state.push("link_open", "a", 1);
      open.attrs = [
        ["href", "#"],
        ["class", "wikilink"],
        ["data-wikilink", target],
      ];
      state.push("text", "", 0).content = label;
      state.push("link_close", "a", -1);
    }
    state.pos = end + 2;
    return true;
  });
}

/** Adds `data-line` (0-based source line) to block elements, used for scroll sync. */
function sourceLines(md: InstanceType<typeof MarkdownIt>) {
  md.core.ruler.push("source_lines", (state) => {
    for (const token of state.tokens) {
      if (token.map && token.nesting >= 0 && token.level === 0) {
        token.attrSet("data-line", String(token.map[0]));
      }
    }
  });
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      } catch {
        /* fall back to plain text */
      }
    }
    return "";
  },
})
  .use(anchor, { tabIndex: false })
  .use(taskLists, { enabled: false, label: true })
  .use(wikiLinks)
  .use(sourceLines);

const defaultFence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase();
  if (lang === "mermaid") {
    const line = token.map ? ` data-line="${token.map[0]}"` : "";
    return `<div class="mermaid-block" data-mermaid${line}>${escapeHtml(token.content)}</div>\n`;
  }
  return defaultFence(tokens, idx, options, env, self);
};

export function renderMarkdown(source: string): string {
  const html = md.render(source);
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ["data-wikilink", "data-mermaid", "data-line"],
    FORBID_TAGS: ["form", "button", "textarea", "select"],
  });
}
