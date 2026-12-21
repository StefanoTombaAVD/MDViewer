<script lang="ts">
  import { onMount } from "svelte";
  import { EditorView, basicSetup } from "codemirror";
  import { EditorState, Compartment } from "@codemirror/state";
  import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
  import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
  import { languages } from "@codemirror/language-data";
  import { tags as t } from "@lezer/highlight";
  import { toLf } from "../lib/text";

  interface Props {
    value: string;
    /** Changes when a different document is loaded (resets undo history). */
    docKey: string | null;
    onchange: (value: string) => void;
    /** Reports the first visible (0-based) line, for scroll sync. */
    ontopline?: (line: number) => void;
  }

  let { value, docKey, onchange, ontopline }: Props = $props();

  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let loadedKey: string | null = null;
  const darkMode = new Compartment();
  const media = window.matchMedia("(prefers-color-scheme: dark)");

  // A single theme for both color schemes: every color is a CSS variable from styles.css.
  const appTheme = EditorView.theme({
    "&": { height: "100%", color: "var(--fg)", backgroundColor: "var(--bg)" },
    ".cm-content": { padding: "18px 0 40px", caretColor: "var(--accent)" },
    ".cm-line": { padding: "0 28px 0 10px" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
    ".cm-gutters": { backgroundColor: "var(--bg)", color: "var(--fg-subtle)", border: "none" },
    ".cm-lineNumbers .cm-gutterElement": { minWidth: "40px", padding: "0 6px 0 14px", fontSize: "12px" },
    ".cm-foldGutter .cm-gutterElement": { color: "var(--fg-subtle)", padding: "0 4px", opacity: "0", transition: "opacity var(--duration) var(--ease)", cursor: "pointer" },
    ".cm-gutters:hover .cm-foldGutter .cm-gutterElement": { opacity: "1" },
    ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--accent) 6%, transparent)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--fg)" },
    ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 14%, transparent)" },
    "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--accent-soft-strong)", outline: "none" },
    "&.cm-focused .cm-nonmatchingBracket": { backgroundColor: "var(--danger-soft)" },
    ".cm-searchMatch": { backgroundColor: "rgb(250 204 21 / .28)", outline: "1px solid rgb(250 204 21 / .5)" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "rgb(250 204 21 / .55)" },
    ".cm-foldPlaceholder": { backgroundColor: "var(--bg-subtle)", border: "none", color: "var(--fg-muted)", padding: "0 6px", borderRadius: "4px" },
    ".cm-panels": { backgroundColor: "var(--bg-elevated)", color: "var(--fg)" },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--border)" },
    ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--border)" },
    ".cm-panel.cm-search": { padding: "8px 10px", fontFamily: "var(--font-ui)", fontSize: "12.5px" },
    ".cm-textfield": {
      backgroundColor: "var(--bg-control)",
      border: "1px solid var(--border-strong)",
      borderRadius: "5px",
      padding: "3px 8px",
      color: "var(--fg)",
    },
    ".cm-button": {
      backgroundImage: "none",
      backgroundColor: "var(--bg-control)",
      border: "1px solid var(--border-strong)",
      borderRadius: "5px",
      padding: "3px 10px",
      color: "var(--fg)",
    },
    ".cm-button:active": { backgroundImage: "none", backgroundColor: "var(--bg-active)" },
    ".cm-panel.cm-search [name=close]": { color: "var(--fg-muted)", fontSize: "18px" },
    ".cm-tooltip": {
      backgroundColor: "var(--bg-elevated)",
      border: "1px solid var(--border)",
      borderRadius: "6px",
      boxShadow: "var(--shadow-md)",
      color: "var(--fg)",
    },
    ".cm-tooltip-autocomplete > ul > li": { padding: "2px 8px !important" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent)", color: "var(--accent-fg)" },
  });

  const appHighlight = HighlightStyle.define([
    { tag: t.heading1, fontSize: "1.2em", fontWeight: "700", color: "var(--fg)" },
    { tag: t.heading2, fontSize: "1.1em", fontWeight: "700", color: "var(--fg)" },
    { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: "700", color: "var(--fg)" },
    { tag: t.strong, fontWeight: "700" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through" },
    { tag: t.link, color: "var(--accent-text)" },
    { tag: t.url, color: "var(--fg-muted)", textDecoration: "underline", textDecorationColor: "var(--border-strong)" },
    { tag: t.monospace, color: "var(--hl-string)" },
    { tag: t.quote, color: "var(--fg-muted)", fontStyle: "italic" },
    { tag: [t.processingInstruction, t.contentSeparator], color: "var(--fg-subtle)" },
    { tag: t.labelName, color: "var(--hl-title)" },
    { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: "var(--hl-keyword)" },
    { tag: [t.string, t.special(t.string), t.regexp], color: "var(--hl-string)" },
    { tag: [t.number, t.bool, t.null, t.atom], color: "var(--hl-number)" },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName))], color: "var(--hl-title)" },
    { tag: [t.typeName, t.className, t.namespace, t.standard(t.variableName)], color: "var(--hl-builtin)" },
    { tag: [t.propertyName, t.attributeName], color: "var(--hl-attr)" },
    { tag: [t.tagName, t.angleBracket], color: "var(--hl-tag)" },
    { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--hl-comment)", fontStyle: "italic" },
    { tag: [t.meta, t.operator, t.punctuation], color: "var(--fg-muted)" },
    { tag: t.invalid, color: "var(--danger)" },
  ]);

  function extensions() {
    return [
      basicSetup,
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      EditorView.lineWrapping,
      appTheme,
      syntaxHighlighting(appHighlight),
      darkMode.of(EditorView.darkTheme.of(media.matches)),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) onchange(u.state.doc.toString());
      }),
      EditorView.domEventHandlers({
        scroll: () => reportTopLine(),
      }),
    ];
  }

  function reportTopLine() {
    if (!view || !ontopline) return;
    const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
    ontopline(view.state.doc.lineAt(block.from).number - 1);
  }

  onMount(() => {
    view = new EditorView({ parent: host, state: EditorState.create({ doc: value, extensions: extensions() }) });
    loadedKey = docKey;
    const onTheme = () => view?.dispatch({ effects: darkMode.reconfigure(EditorView.darkTheme.of(media.matches)) });
    media.addEventListener("change", onTheme);
    return () => {
      media.removeEventListener("change", onTheme);
      view?.destroy();
    };
  });

  $effect(() => {
    const v = value;
    const key = docKey;
    if (!view) return;
    if (key !== loadedKey) {
      // New document: fresh state so undo history does not leak between files.
      loadedKey = key;
      view.setState(EditorState.create({ doc: v, extensions: extensions() }));
    } else if (toLf(v) !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } });
    }
  });

  export function focus() {
    view?.focus();
  }
</script>

<div class="editor" bind:this={host}></div>

<style>
  .editor {
    height: 100%;
    overflow: hidden;
    background: var(--bg);
  }
  .editor :global(.cm-editor) {
    height: 100%;
    font-size: 13.5px;
  }
  .editor :global(.cm-editor.cm-focused) {
    outline: none;
  }
  .editor :global(.cm-scroller) {
    font-family: var(--font-mono);
    line-height: 1.65;
  }
  /* Higher specificity than CodeMirror's base theme selection colors. */
  .editor :global(.cm-editor .cm-selectionLayer .cm-selectionBackground) {
    background: var(--selection) !important;
  }
  .editor :global(.cm-editor .cm-content ::selection) {
    background: var(--selection) !important;
  }
</style>
