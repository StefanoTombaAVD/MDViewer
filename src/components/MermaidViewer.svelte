<script lang="ts">
  import { onMount, tick } from "svelte";
  import { renderMermaidSvg } from "../lib/mermaid";
  import { createPanZoom, fitTransform, type PanZoom } from "../lib/panzoom";
  import Icon from "./Icon.svelte";

  interface Props {
    source: string;
    onclose: () => void;
  }
  let { source, onclose }: Props = $props();

  const MIN = 0.05;
  const MAX = 8;
  let viewport: HTMLDivElement;
  let canvas: HTMLDivElement;
  let closeButton: HTMLButtonElement;
  let panzoom: PanZoom | undefined;
  let size = { width: 0, height: 0 };
  let percent = $state(100);
  let error = $state<string | null>(null);

  function fit() {
    if (!panzoom || !viewport) return;
    panzoom.set(fitTransform(size.width, size.height, viewport.clientWidth, viewport.clientHeight, 32, 2));
  }

  function actualSize() {
    if (!panzoom || !viewport) return;
    panzoom.set({ scale: 1, x: (viewport.clientWidth - size.width) / 2, y: (viewport.clientHeight - size.height) / 2 });
  }

  /** Gives the SVG its natural size (Mermaid emits width="100%" plus a max-width). */
  function naturalSize(svg: SVGSVGElement) {
    const box = svg.viewBox?.baseVal;
    const width = box && box.width > 0 ? box.width : svg.getBBox().width;
    const height = box && box.height > 0 ? box.height : svg.getBBox().height;
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.style.maxWidth = "none";
    return { width, height };
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onclose();
    } else if (event.key === "+" || event.key === "=") {
      panzoom?.zoomBy(1.25);
    } else if (event.key === "-") {
      panzoom?.zoomBy(0.8);
    } else if (event.key === "0") {
      fit();
    }
  }

  onMount(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    let disposed = false;
    const observer = new ResizeObserver(() => fit());
    closeButton.focus();
    (async () => {
      try {
        const svg = await renderMermaidSvg(source);
        if (disposed) return;
        canvas.innerHTML = svg;
        await tick();
        const element = canvas.querySelector("svg");
        if (!element) return;
        size = naturalSize(element);
        panzoom = createPanZoom(viewport, canvas, {
          min: MIN,
          max: MAX,
          requireModifier: false,
          panOnlyWhenTransformed: false,
          onchange: (t) => (percent = Math.round(t.scale * 100)),
        });
        fit();
        observer.observe(viewport);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    })();
    return () => {
      disposed = true;
      observer.disconnect();
      panzoom?.destroy();
      previousFocus?.focus?.();
    };
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div class="mermaid-viewer" role="dialog" aria-modal="true" aria-label="Diagramma Mermaid a tutto schermo">
  <div class="viewer-toolbar">
    <span class="viewer-title">Diagramma</span>
    <span class="viewer-hint">Rotella per lo zoom · trascina per spostare · Esc per chiudere</span>
    <div class="viewer-actions">
      <button class="btn btn-icon" onclick={() => panzoom?.zoomBy(0.8)} title="Riduci (-)" aria-label="Riduci">
        <Icon name="zoom-out" size={16} />
      </button>
      <button class="btn zoom-value" onclick={actualSize} title="Dimensione reale (100%)">{percent}%</button>
      <button class="btn btn-icon" onclick={() => panzoom?.zoomBy(1.25)} title="Ingrandisci (+)" aria-label="Ingrandisci">
        <Icon name="zoom-in" size={16} />
      </button>
      <button class="btn" onclick={fit} title="Adatta alla finestra (0)">
        <Icon name="fit" size={15} />Adatta
      </button>
      <button class="btn btn-icon" bind:this={closeButton} onclick={onclose} title="Chiudi (Esc)" aria-label="Chiudi">
        <Icon name="x" size={16} />
      </button>
    </div>
  </div>
  <div class="viewer-stage" bind:this={viewport}>
    <div class="viewer-canvas" bind:this={canvas}></div>
    {#if error}
      <div class="viewer-error">Errore Mermaid: {error}</div>
    {/if}
  </div>
</div>

<style>
  .mermaid-viewer {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background: var(--bg);
  }
  .viewer-toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    padding: 7px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--bg-toolbar);
  }
  .viewer-title { font-size: var(--text-base); font-weight: 650; }
  .viewer-hint { color: var(--fg-subtle); font-size: var(--text-xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .viewer-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
  .viewer-actions .btn { height: 28px; }
  .viewer-actions .btn-icon { width: 28px; }
  .zoom-value { min-width: 58px; justify-content: center; font-variant-numeric: tabular-nums; }
  .viewer-stage {
    position: relative;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    background-color: var(--bg);
    background-image: radial-gradient(var(--grid-dot) 1px, transparent 1.2px);
    background-size: 22px 22px;
  }
  .viewer-stage:global(.is-panning) { cursor: grabbing; }
  .viewer-canvas { position: absolute; top: 0; left: 0; width: max-content; }
  .viewer-canvas :global(svg) { display: block; }
  .viewer-error { padding: 24px; color: var(--danger); font-weight: 600; }
</style>
