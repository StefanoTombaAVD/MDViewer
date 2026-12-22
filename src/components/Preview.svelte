<script lang="ts">
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { renderMarkdown } from "../lib/markdown";
  import { mermaidSource, renderMermaidBlocks } from "../lib/mermaid";
  import { createPanZoom, IDENTITY, type PanZoom } from "../lib/panzoom";
  import { dirname, hasScheme, resolvePath } from "../lib/paths";
  import { shortcut } from "../lib/shortcuts";
  import { ICONS, type IconName } from "./Icon.svelte";
  import MermaidViewer from "./MermaidViewer.svelte";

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
  let zoomers = new Map<Element, PanZoom>();
  let expandedSource = $state<string | null>(null);

  const MERMAID_TOOLS: { action: string; icon: IconName; label: string }[] = [
    { action: "zoom-out", icon: "zoom-out", label: `Riduci (${shortcut("Mod")}+rotella)` },
    { action: "zoom-in", icon: "zoom-in", label: `Ingrandisci (${shortcut("Mod")}+rotella)` },
    { action: "reset", icon: "fit", label: "Reimposta zoom" },
    { action: "expand", icon: "expand", label: "Espandi a tutto schermo (doppio clic)" },
  ];

  function iconMarkup(name: IconName): string {
    const paths = ICONS[name].map((d) => `<path d="${d}"/>`).join("");
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  function destroyZoomers() {
    zoomers.forEach((zoomer) => zoomer.destroy());
    zoomers = new Map();
  }

  /** Adds the zoom toolbar and Ctrl+wheel / drag zoom to every rendered diagram. */
  function enhanceMermaid(el: HTMLElement) {
    for (const block of Array.from(el.querySelectorAll<HTMLElement>(".mermaid-block.rendered"))) {
      const viewport = block.querySelector<HTMLElement>(".mermaid-viewport");
      const canvas = block.querySelector<HTMLElement>(".mermaid-canvas");
      if (!viewport || !canvas || zoomers.has(block)) continue;
      zoomers.set(block, createPanZoom(viewport, canvas, { min: 0.25, max: 6, requireModifier: true, panOnlyWhenTransformed: true }));
      const tools = document.createElement("div");
      tools.className = "mermaid-tools";
      for (const tool of MERMAID_TOOLS) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.mermaidAction = tool.action;
        button.title = tool.label;
        button.setAttribute("aria-label", tool.label);
        button.innerHTML = iconMarkup(tool.icon);
        tools.append(button);
      }
      block.append(tools);
    }
  }

  function mermaidAction(block: HTMLElement, action: string) {
    const zoomer = zoomers.get(block);
    if (action === "expand") {
      const source = mermaidSource(block);
      if (source) expandedSource = source;
    } else if (action === "zoom-in") {
      zoomer?.zoomBy(1.25);
    } else if (action === "zoom-out") {
      zoomer?.zoomBy(0.8);
    } else if (action === "reset") {
      zoomer?.set(IDENTITY);
    }
  }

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
    destroyZoomers();
    container.innerHTML = html;
    if (path) fixImages(container, dirname(path));
    await renderMermaidBlocks(container, () => gen !== generation);
    if (gen === generation) enhanceMermaid(container);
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
    const target = e.target as HTMLElement;
    const tool = target.closest<HTMLElement>("[data-mermaid-action]");
    if (tool) {
      const block = tool.closest<HTMLElement>(".mermaid-block");
      if (block) mermaidAction(block, tool.dataset.mermaidAction ?? "");
      return;
    }
    const a = target.closest("a");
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

  function ondblclick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest("[data-mermaid-action], a")) return;
    const block = target.closest<HTMLElement>(".mermaid-block.rendered");
    if (!block) return;
    window.getSelection()?.removeAllRanges();
    mermaidAction(block, "expand");
  }

  $effect(() => () => destroyZoomers());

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
  <div class="markdown-body" bind:this={container} {onclick} {ondblclick}></div>
</div>

{#if expandedSource !== null}
  <MermaidViewer source={expandedSource} onclose={() => (expandedSource = null)} />
{/if}

<style>
  .preview-scroller {
    height: 100%;
    overflow: auto;
  }
</style>
