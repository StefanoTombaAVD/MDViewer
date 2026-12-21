<script lang="ts">
  import { onDestroy } from "svelte";
  import cytoscape, { type Core, type ElementsDefinition, type StylesheetJson } from "cytoscape";
  import type { Graph, GraphEdge } from "../lib/api";
  import { samePath } from "../lib/paths";

  interface Props {
    graph: Graph | null;
    currentPath: string | null;
    mode: "graph" | "tree";
    onopen: (path: string) => void;
  }
  let { graph, currentPath, mode, onopen }: Props = $props();

  let host: HTMLDivElement;
  let cy: Core | undefined;
  let depth = $state<"all" | "1" | "2" | "3">("all");
  let direction = $state<"out" | "in">("out");
  let palette: Record<string, string> = {};

  function cssColor(name: string, fallback: string): string {
    return palette[name] || fallback;
  }

  function graphElements(): ElementsDefinition {
    if (!graph) return { nodes: [], edges: [] };
    if (depth === "all" || !currentPath) {
      return {
        nodes: graph.nodes.map((node) => ({ data: { ...node } })),
        edges: graph.edges.map((edge) => ({ data: { ...edge, id: `${encodeURIComponent(edge.source)}->${encodeURIComponent(edge.target)}` } })),
      };
    }

    const maxDepth = Number(depth);
    const allowed = new Set<string>([currentPath]);
    let frontier = [currentPath];
    for (let hop = 0; hop < maxDepth; hop += 1) {
      const next: string[] = [];
      for (const edge of graph.edges) {
        if (frontier.some((id) => samePath(edge.source, id))) next.push(edge.target);
        if (frontier.some((id) => samePath(edge.target, id))) next.push(edge.source);
      }
      frontier = [...new Set(next.filter((id) => !allowed.has(id)))];
      frontier.forEach((id) => allowed.add(id));
      if (frontier.length === 0) break;
    }
    return {
      nodes: graph.nodes.filter((node) => allowed.has(node.id)).map((node) => ({ data: { ...node } })),
      edges: graph.edges
        .filter((edge) => allowed.has(edge.source) && allowed.has(edge.target))
        .map((edge) => ({ data: { ...edge, id: `${encodeURIComponent(edge.source)}->${encodeURIComponent(edge.target)}` } })),
    };
  }

  function treeElements(): ElementsDefinition {
    if (!graph || !currentPath) return { nodes: [], edges: [] };
    const included = new Set<string>([currentPath]);
    const edges: GraphEdge[] = [];
    const queue = [currentPath];
    while (queue.length) {
      const from = queue.shift()!;
      const candidates = graph.edges.filter((edge) =>
        direction === "out" ? samePath(edge.source, from) : samePath(edge.target, from)
      );
      for (const edge of candidates) {
        const next = direction === "out" ? edge.target : edge.source;
        if (included.has(next)) continue;
        included.add(next);
        edges.push(edge);
        queue.push(next);
      }
    }
    return {
      nodes: graph.nodes.filter((node) => included.has(node.id)).map((node) => ({ data: { ...node } })),
      edges: edges.map((edge) => {
        const source = direction === "out" ? edge.source : edge.target;
        const target = direction === "out" ? edge.target : edge.source;
        return { data: { ...edge, source, target, id: `${encodeURIComponent(source)}->${encodeURIComponent(target)}` } };
      }),
    };
  }

  function styles(): StylesheetJson {
    const fg = cssColor("fg", "#172033");
    const muted = cssColor("fg-muted", "#64748b");
    const border = cssColor("border", "#d8dee8");
    const accent = cssColor("accent", "#2563eb");
    const bg = cssColor("bg-elevated", "#f8fafc");
    return [
      { selector: "node", style: { label: "data(label)", color: fg, "background-color": bg, "border-width": 2, "border-color": border, width: 70, height: 38, "font-size": 12, "text-wrap": "ellipsis", "text-max-width": "120px", padding: "6px" } },
      { selector: 'node[kind = "outside"]', style: { "background-color": muted, color: "white", "border-style": "double" } },
      { selector: 'node[kind = "missing"]', style: { "background-color": bg, color: muted, "border-color": muted, "border-style": "dashed", opacity: 0.62 } },
      { selector: "node.current", style: { "background-color": accent, color: "#fff", "border-color": accent, "border-width": 4 } },
      { selector: "node.hover-neighbour", style: { "border-color": accent, "border-width": 4 } },
      { selector: "node.dimmed", style: { opacity: 0.2 } },
      { selector: "edge", style: { width: "mapData(count, 1, 6, 1, 8)", "line-color": border, "target-arrow-color": border, "target-arrow-shape": "triangle", "curve-style": "bezier", opacity: 0.8 } },
      { selector: "edge.hover-neighbour", style: { "line-color": accent, "target-arrow-color": accent, opacity: 1 } },
      { selector: "edge.dimmed", style: { opacity: 0.12 } },
    ];
  }

  function draw() {
    if (!host) return;
    cy?.destroy();
    cy = undefined;
    if (!graph || graph.nodes.length === 0) return;
    const elements = mode === "tree" ? treeElements() : graphElements();
    cy = cytoscape({
      container: host,
      elements,
      style: styles(),
      layout: {
        name: mode === "tree" ? "breadthfirst" : "cose",
        ...(mode === "tree"
          ? { directed: true, roots: currentPath ? `[id = "${CSS.escape(currentPath)}"]` : undefined, spacingFactor: 1.25 }
          : { animate: false, nodeRepulsion: 8000, idealEdgeLength: 90 }),
        fit: true,
        padding: 30,
      },
    });
    if (currentPath) cy.nodes().filter((node) => samePath(node.id(), currentPath)).addClass("current");
    cy.on("tap", "node", (event) => {
      const path = event.target.id();
      const node = graph.nodes.find((candidate) => samePath(candidate.id, path));
      if (node && node.kind !== "missing") onopen(path);
    });
    cy.on("mouseover", "node", (event) => {
      const neighbourhood = event.target.closedNeighborhood();
      cy!.elements().addClass("dimmed");
      neighbourhood.removeClass("dimmed").addClass("hover-neighbour");
    });
    cy.on("mouseout", "node", () => cy?.elements().removeClass("dimmed hover-neighbour"));
  }

  $effect(() => {
    void graph;
    void currentPath;
    void mode;
    void depth;
    void direction;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const readPalette = () => {
      const style = getComputedStyle(document.documentElement);
      palette = Object.fromEntries(["fg", "fg-muted", "border", "accent", "bg-elevated"].map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
      draw();
    };
    readPalette();
    media.addEventListener("change", readPalette);
    return () => {
      media.removeEventListener("change", readPalette);
      cy?.destroy();
      cy = undefined;
    };
  });

  onDestroy(() => cy?.destroy());
</script>

<section class="relations-view">
  <div class="relations-toolbar">
    {#if mode === "graph"}
      <label>
        Profondità
        <select bind:value={depth} disabled={!currentPath}>
          <option value="all">Tutti</option>
          <option value="1">1 hop</option>
          <option value="2">2 hop</option>
          <option value="3">3 hop</option>
        </select>
      </label>
    {:else}
      <div class="segmented" aria-label="Direzione albero">
        <button class:active={direction === "out"} onclick={() => (direction = "out")}>In uscita</button>
        <button class:active={direction === "in"} onclick={() => (direction = "in")}>In entrata</button>
      </div>
    {/if}
    <button onclick={() => cy?.fit(undefined, 30)}>Adatta</button>
    <div class="relations-legend" aria-label="Legenda">
      <span class="legend-item"><i class="legend-dot current"></i>Corrente</span>
      <span class="legend-item"><i class="legend-dot outside"></i>Esterno</span>
      <span class="legend-item"><i class="legend-dot missing"></i>Mancante</span>
    </div>
  </div>
  <div class="relations-stage" bind:this={host}></div>
  {#if mode === "tree" && !currentPath}
    <div class="relations-message">Apri un file per visualizzare l'albero.</div>
  {:else if !graph || graph.nodes.length === 0}
    <div class="relations-message">Nessuna relazione disponibile.</div>
  {/if}
</section>

<style>
  .relations-view { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; }
  .relations-toolbar { display: flex; align-items: center; gap: .65rem; padding: .5rem .7rem; border-bottom: 1px solid var(--border); overflow-x: auto; }
  .relations-toolbar label { display: flex; align-items: center; gap: .35rem; white-space: nowrap; }
  .relations-legend { display: flex; align-items: center; gap: .6rem; margin-left: auto; color: var(--fg-muted); font-size: .8rem; white-space: nowrap; }
  .legend-item { display: inline-flex; align-items: center; gap: .25rem; }
  .legend-dot { width: .65rem; height: .65rem; border: 1px solid var(--border); background: var(--bg-elevated); border-radius: 50%; }
  .legend-dot.current { background: var(--accent); }
  .legend-dot.outside { background: var(--fg-muted); }
  .legend-dot.missing { border-style: dashed; background: transparent; }
  .segmented { display: inline-flex; }
  .relations-stage { min-height: 0; }
  .relations-message { position: absolute; inset: 3rem 0 0; display: grid; place-items: center; color: var(--fg-muted); pointer-events: none; }
</style>
