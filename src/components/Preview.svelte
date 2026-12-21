<script lang="ts">
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { renderMarkdown } from "../lib/markdown";
  import { renderMermaidBlocks } from "../lib/mermaid";
  import { dirname, hasScheme, resolvePath } from "../lib/paths";

  interface Props {
    source: string;
    filePath: string | null;
    root: string;
    /** Called when the user clicks a link that is not an in-page anchor. */
    onlink: (href: string, wiki: boolean) => void;
    /** Debounce (ms) applied while the source is being edited. */
    delay?: number;
  }

  let { source, filePath, root, onlink, delay = 0 }: Props = $props();

  let container: HTMLDivElement;
  let scroller: HTMLDivElement;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function safeDecode(s: string): string {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  }

  function fixImages(el: HTMLElement, baseDir: string) {
    for (const img of Array.from(el.querySelectorAll("img"))) {
      const src = img.getAttribute("src");
      if (!src || hasScheme(src) || src.startsWith("//")) continue;
      const clean = safeDecode(src.split(/[?#]/)[0]);
      img.src = convertFileSrc(resolvePath(baseDir, clean, root));
    }
  }

  async function render(text: string, path: string | null) {
    const gen = ++generation;
    const html = renderMarkdown(text);
    if (!container) return;
    container.innerHTML = html;
    if (path) fixImages(container, dirname(path));
    await renderMermaidBlocks(container, () => gen !== generation);
  }

  $effect(() => {
    const text = source;
    const path = filePath;
    clearTimeout(timer);
    if (delay > 0) {
      timer = setTimeout(() => render(text, path), delay);
    } else {
      render(text, path);
    }
    return () => clearTimeout(timer);
  });

  // Scroll to the top whenever a different file is shown.
  $effect(() => {
    void filePath;
    scroller?.scrollTo({ top: 0 });
  });

  function onclick(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    e.preventDefault();
    const wiki = a.getAttribute("data-wikilink");
    if (wiki !== null) {
      onlink(wiki, true);
      return;
    }
    const href = a.getAttribute("href");
    if (!href) return;
    if (href.startsWith("#")) {
      scrollToAnchor(href.slice(1));
    } else {
      onlink(href, false);
    }
  }

  export function scrollToAnchor(id: string) {
    const decoded = safeDecode(id);
    const target = container?.querySelector(`[id="${CSS.escape(decoded)}"]`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** Scrolls so that the block generated from source `line` is at the top. */
  export function scrollToLine(line: number) {
    if (!container || !scroller) return;
    const blocks = Array.from(container.querySelectorAll<HTMLElement>("[data-line]"));
    let best: HTMLElement | null = null;
    let next: HTMLElement | null = null;
    for (const b of blocks) {
      const l = Number(b.dataset.line);
      if (l <= line) best = b;
      else {
        next = b;
        break;
      }
    }
    if (!best) {
      scroller.scrollTop = 0;
      return;
    }
    const top = (el: HTMLElement) => el.getBoundingClientRect().top - container.getBoundingClientRect().top;
    let y = top(best);
    if (next) {
      const from = Number(best.dataset.line);
      const to = Number(next.dataset.line);
      if (to > from) y += ((line - from) / (to - from)) * (top(next) - y);
    }
    scroller.scrollTop = y;
  }
</script>

<div class="preview-scroller" bind:this={scroller}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="markdown-body" bind:this={container} {onclick}></div>
</div>

<style>
  .preview-scroller {
    height: 100%;
    overflow: auto;
  }
</style>
