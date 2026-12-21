<script lang="ts">
  import { onMount } from "svelte";
  import { EditorView, basicSetup } from "codemirror";
  import { EditorState, Compartment } from "@codemirror/state";
  import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
  import { languages } from "@codemirror/language-data";
  import { oneDark } from "@codemirror/theme-one-dark";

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
  const theme = new Compartment();
  const media = window.matchMedia("(prefers-color-scheme: dark)");

  function extensions() {
    return [
      basicSetup,
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      EditorView.lineWrapping,
      theme.of(media.matches ? oneDark : []),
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
    const onTheme = () => view?.dispatch({ effects: theme.reconfigure(media.matches ? oneDark : []) });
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
    } else if (v !== view.state.doc.toString()) {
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
  }
  .editor :global(.cm-editor) {
    height: 100%;
    font-size: 14px;
  }
  .editor :global(.cm-editor.cm-focused) {
    outline: none;
  }
  .editor :global(.cm-scroller) {
    font-family: var(--font-mono);
    line-height: 1.55;
  }
</style>
