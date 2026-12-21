<script lang="ts" module>
  import cytoscape from "cytoscape";
  import fcose from "cytoscape-fcose";
  import dagre from "cytoscape-dagre";

  cytoscape.use(fcose);
  cytoscape.use(dagre);
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import type { Core, ElementsDefinition, NodeSingular, StylesheetJson } from "cytoscape";
  import type { Graph, GraphEdge } from "../lib/api";
  import { groupByFolder } from "../lib/folders";
  import { samePath } from "../lib/paths";
  import Icon from "./Icon.svelte";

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
  const GROUP_FOLDERS_KEY = "mdviewer.groupFolders";
  let groupFolders = $state(localStorage.getItem(GROUP_FOLDERS_KEY) !== "false");
  let stats = $state({ nodes: 0, edges: 0 });

  function toggleGroupFolders() {
    groupFolders = !groupFolders;
    localStorage.setItem(GROUP_FOLDERS_KEY, String(groupFolders));
  }
  let palette: Record<string, string> = {};
  const PALETTE_TOKENS = ["fg", "fg-muted", "fg-subtle", "border", "border-strong", "accent", "accent-fg", "accent-text", "accent-tint", "bg", "bg-elevated", "graph-outside", "font-ui"];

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

  let measureContext: CanvasRenderingContext2D | null = null;
  function labelWidth(label: string, font: string): number {
    measureContext ??= document.createElement("canvas").getContext("2d");
    if (!measureContext) return label.length * 7;
    measureContext.font = `600 12px ${font}`;
    return measureContext.measureText(label).width;
  }

  function styles(): StylesheetJson {
    const fg = cssColor("fg", "#1a1d24");
    const muted = cssColor("fg-muted", "#5b6472");
    const subtle = cssColor("fg-subtle", "#8a92a0");
    const accent = cssColor("accent", "#4f46e5");
    const accentFg = cssColor("accent-fg", "#ffffff");
    const accentText = cssColor("accent-text", "#4338ca");
    const tint = cssColor("accent-tint", "#eef0ff");
    const bg = cssColor("bg", "#ffffff");
    const surface = cssColor("bg-elevated", "#f8f9fb");
    const outside = cssColor("graph-outside", "#0d9488");
    const font = cssColor("font-ui", "system-ui, sans-serif");
    const tree = mode === "tree";

    const nodeBase = tree
      ? {
          shape: "round-rectangle",
          "corner-radius": 8,
          width: (node: NodeSingular) => Math.min(220, Math.max(64, labelWidth(String(node.data("label") ?? ""), font) + 30)),
          height: 32,
          "text-valign": "center",
          "text-halign": "center",
          "text-max-width": "190px",
          "font-weight": 600,
        }
      : {
          shape: "ellipse",
          width: "mapData(deg, 0, 10, 16, 36)",
          height: "mapData(deg, 0, 10, 16, 36)",
          "text-valign": "bottom",
          "text-halign": "center",
          "text-margin-y": 6,
          "text-max-width": "150px",
          "text-background-color": bg,
          "text-background-opacity": 0.82,
          "text-background-padding": "2px",
          "text-background-shape": "round-rectangle",
          "font-weight": 500,
        };

    return [
      { selector: "core", style: { "active-bg-color": accent, "active-bg-opacity": 0.08, "selection-box-color": accent, "selection-box-border-color": accent } },
      {
        selector: "node",
        style: {
          ...nodeBase,
          label: "data(label)",
          color: fg,
          "font-family": font,
          "font-size": 12,
          "text-wrap": "ellipsis",
          "min-zoomed-font-size": 7,
          "background-color": tint,
          "border-width": 1.5,
          "border-color": accent,
          "border-opacity": 0.6,
          "overlay-opacity": 0,
          "transition-property": "opacity, border-color, border-width, background-color",
          "transition-duration": 150,
        },
      },
      {
        selector: 'node[kind = "outside"]',
        style: { "background-color": outside, "background-opacity": 0.16, "border-color": outside, "border-opacity": 1, color: tree ? outside : fg },
      },
      {
        selector: 'node[kind = "missing"]',
        style: {
          "background-color": surface,
          "background-opacity": tree ? 1 : 0,
          "border-color": subtle,
          "border-style": "dashed",
          "border-opacity": 1,
          color: muted,
          "font-style": "italic",
        },
      },
      {
        selector: "node.current",
        style: {
          "background-color": accent,
          "background-opacity": 1,
          "border-color": accent,
          "border-opacity": 1,
          "border-width": 2,
          color: tree ? accentFg : accentText,
          "font-weight": 700,
          "underlay-color": accent,
          "underlay-opacity": 0.18,
          "underlay-padding": 6,
          "underlay-shape": tree ? "round-rectangle" : "ellipse",
          "z-index": 10,
        },
      },
      { selector: "node:active", style: { "overlay-color": accent, "overlay-opacity": 0.12, "overlay-padding": 5 } },
      { selector: "node.hover-neighbour", style: { "border-color": accent, "border-opacity": 1, "border-width": 2.5 } },
      {
        selector: "node.folder",
        style: {
          shape: "round-rectangle",
          "corner-radius": 10,
          padding: "18px",
          "background-color": surface,
          "background-opacity": 0.6,
          "border-color": cssColor("border-strong", "#c5cad3"),
          "border-style": "dashed",
          "border-width": 1.5,
          "border-opacity": 1,
          color: muted,
          "font-size": 11,
          "font-weight": 600,
          "font-style": "normal",
          "text-valign": "top",
          "text-halign": "center",
          "text-margin-y": -3,
          "text-max-width": "240px",
          "text-background-opacity": 0,
          "compound-sizing-wrt-labels": "include",
          "overlay-opacity": 0,
          "underlay-opacity": 0,
        },
      },
      { selector: "node.dimmed", style: { opacity: 0.18 } },
      {
        selector: "edge",
        style: {
          width: "mapData(count, 1, 6, 1.2, 4)",
          "line-color": subtle,
          "target-arrow-color": subtle,
          "target-arrow-shape": "triangle",
          "arrow-scale": 0.9,
          ...(tree
            ? { "curve-style": "taxi", "taxi-direction": "downward", "taxi-turn": "50%", "taxi-radius": 10 }
            : { "curve-style": "unbundled-bezier", "control-point-distances": [16], "control-point-weights": [0.5] }),
          "source-distance-from-node": 2,
          "target-distance-from-node": 3,
          opacity: 0.55,
          "overlay-opacity": 0,
          "transition-property": "opacity, line-color, target-arrow-color",
          "transition-duration": 150,
        },
      },
      { selector: "edge[count > 1]", style: { "line-color": muted, "target-arrow-color": muted, opacity: 0.7 } },
      { selector: "edge.hover-neighbour", style: { "line-color": accent, "target-arrow-color": accent, opacity: 1, "z-index": 9 } },
      { selector: "edge.dimmed", style: { opacity: 0.1 } },
    ] as StylesheetJson;
  }

  function draw() {
    if (!host) return;
    cy?.destroy();
    cy = undefined;
    stats = { nodes: 0, edges: 0 };
    if (!graph || graph.nodes.length === 0) return;
    const elements = mode === "tree" ? treeElements() : graphElements();
    const degree = new Map<string, number>();
    for (const edge of elements.edges) {
      degree.set(edge.data.source, (degree.get(edge.data.source) ?? 0) + 1);
      degree.set(edge.data.target, (degree.get(edge.data.target) ?? 0) + 1);
    }
    for (const node of elements.nodes) {
      node.data.deg = degree.get(node.data.id ?? "") ?? 0;
      node.classes = currentPath && samePath(node.data.id ?? "", currentPath) ? "doc current" : "doc";
    }
    let grouped = false;
    if (groupFolders) {
      const { folders, parentOf } = groupByFolder(elements.nodes.map((node) => node.data as { id: string; rel: string; kind: string }));
      for (const node of elements.nodes) {
        const parent = parentOf.get(node.data.id ?? "");
        if (parent) node.data.parent = parent;
      }
      // Folder boxes go first so that compound parents exist before their children.
      elements.nodes.unshift(
        ...folders.map((folder) => ({ data: { id: folder.id, label: folder.label, rel: folder.path, kind: "folder", parent: folder.parent, deg: 0 }, classes: "folder" }))
      );
      grouped = folders.length > 0;
    }
    cy = cytoscape({
      container: host,
      elements,
      style: styles(),
      autounselectify: true,
      boxSelectionEnabled: false,
      minZoom: 0.15,
      maxZoom: 1.25,
      wheelSensitivity: 0.3,
    });
    // Roots are passed as a collection: selector strings break on Windows paths with backslashes.
    const roots = cy.nodes(".current");
    const layout = grouped
      ? mode === "tree"
        ? { name: "dagre", rankDir: "TB", nodeSep: 28, rankSep: 64, edgeSep: 12 }
        : {
            name: "fcose",
            animate: false,
            quality: "proof",
            randomize: true,
            nodeRepulsion: () => 9000,
            idealEdgeLength: () => 90,
            edgeElasticity: () => 0.3,
            nestingFactor: 0.4,
            gravity: 0.3,
            gravityCompound: 1.2,
            numIter: 2500,
            tile: true,
            tilingPaddingVertical: 18,
            tilingPaddingHorizontal: 18,
          }
      : mode === "tree"
        ? { name: "breadthfirst", directed: true, roots: roots.nonempty() ? roots : undefined, spacingFactor: 1.1 }
        : { name: "cose", animate: false, nodeRepulsion: () => 400000, idealEdgeLength: () => 90, edgeElasticity: () => 100, gravity: 40, numIter: 2000 };
    cy.layout({ ...layout, nodeDimensionsIncludeLabels: true, fit: true, padding: 48 } as cytoscape.LayoutOptions).run();
    cy.maxZoom(3);
    const docs = cy.nodes(".doc");
    stats = { nodes: docs.length, edges: cy.edges().length };
    cy.on("tap", "node.doc", (event) => {
      const path = event.target.id();
      const node = graph.nodes.find((candidate) => samePath(candidate.id, path));
      if (node && node.kind !== "missing") onopen(path);
    });
    cy.on("mouseover", "node.doc", (event) => {
      const neighbourhood = event.target.closedNeighborhood();
      cy!.elements().not(".folder").addClass("dimmed");
      neighbourhood.removeClass("dimmed").addClass("hover-neighbour");
      host.style.cursor = event.target.data("kind") === "missing" ? "not-allowed" : "pointer";
    });
    cy.on("mouseout", "node.doc", () => {
      cy?.elements().removeClass("dimmed hover-neighbour");
      host.style.cursor = "";
    });
  }

  function fit() {
    if (!cy) return;
    cy.animate({ fit: { eles: cy.elements(), padding: 40 } }, { duration: 260, easing: "ease-out-cubic" });
  }

  $effect(() => {
    void graph;
    void currentPath;
    void mode;
    void depth;
    void direction;
    void groupFolders;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const readPalette = () => {
      const style = getComputedStyle(document.documentElement);
      palette = Object.fromEntries(PALETTE_TOKENS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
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

<section class="relations-view" aria-label={mode === "graph" ? "Grafo delle relazioni" : "Albero dei collegamenti"}>
  <div class="relations-toolbar">
    <div class="relations-title">
      <Icon name={mode === "graph" ? "graph" : "tree"} size={16} />
      <span>{mode === "graph" ? "Grafo delle relazioni" : "Albero dei collegamenti"}</span>
    </div>
    <span class="toolbar-divider" aria-hidden="true"></span>
    {#if mode === "graph"}
      <label class="field">
        <span>Profondità</span>
        <select class="select" bind:value={depth} disabled={!currentPath} title={currentPath ? "Distanza massima dal file corrente" : "Apri un file per filtrare per distanza"}>
          <option value="all">Tutti</option>
          <option value="1">1 hop</option>
          <option value="2">2 hop</option>
          <option value="3">3 hop</option>
        </select>
      </label>
    {:else}
      <div class="segmented" role="group" aria-label="Direzione albero">
        <button aria-pressed={direction === "out"} onclick={() => (direction = "out")} title="Link in uscita dal file corrente">
          <Icon name="arrow-out" size={14} />In uscita
        </button>
        <button aria-pressed={direction === "in"} onclick={() => (direction = "in")} title="Link in entrata verso il file corrente">
          <Icon name="arrow-in" size={14} />In entrata
        </button>
      </div>
    {/if}
    <button
      class="btn toggle"
      aria-pressed={groupFolders}
      onclick={toggleGroupFolders}
      title={groupFolders ? "Non raggruppare i file per cartella" : "Raggruppa i file per cartella"}
    >
      <Icon name="folder" size={15} />Cartelle
    </button>
    <button class="btn" onclick={fit} disabled={stats.nodes === 0} title="Adatta il diagramma alla finestra">
      <Icon name="fit" size={15} />Adatta
    </button>
    <div class="relations-legend" aria-label="Legenda">
      {#if stats.nodes > 0}
        <span class="stats">{stats.nodes} {stats.nodes === 1 ? "documento" : "documenti"} · {stats.edges} link</span>
      {/if}
      <span class="legend-item"><i class="legend-dot current"></i>Corrente</span>
      <span class="legend-item"><i class="legend-dot file"></i>Documento</span>
      <span class="legend-item"><i class="legend-dot outside"></i>Esterno</span>
      <span class="legend-item"><i class="legend-dot missing"></i>Mancante</span>
      {#if groupFolders}
        <span class="legend-item"><i class="legend-dot folder"></i>Cartella</span>
      {/if}
    </div>
  </div>
  <div class="relations-stage" bind:this={host}></div>
  {#if mode === "tree" && !currentPath}
    <div class="relations-message">
      <div class="message-card">
        <Icon name="tree" size={24} strokeWidth={1.5} />
        <strong>Nessun file aperto</strong>
        <span>Apri un file per visualizzare l'albero dei collegamenti.</span>
      </div>
    </div>
  {:else if !graph || graph.nodes.length === 0}
    <div class="relations-message">
      <div class="message-card">
        <Icon name="graph" size={24} strokeWidth={1.5} />
        <strong>Nessuna relazione disponibile</strong>
        <span>I collegamenti tra i file Markdown appariranno qui.</span>
      </div>
    </div>
  {/if}
</section>

<style>
  .relations-view { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; background: var(--bg); }
  .relations-toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 46px;
    padding: 7px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .relations-toolbar > * { flex-shrink: 0; }
  .relations-title { display: flex; align-items: center; gap: 8px; font-size: var(--text-base); font-weight: 650; white-space: nowrap; }
  .relations-title :global(svg) { color: var(--accent); }
  .toolbar-divider { width: 1px; height: 20px; background: var(--border); }
  .field { display: flex; align-items: center; gap: 8px; color: var(--fg-muted); font-size: var(--text-sm); white-space: nowrap; }
  .field .select { height: 28px; }
  .segmented button :global(svg) { margin-right: -1px; }
  .btn { height: 28px; }

  .relations-legend {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    color: var(--fg-muted);
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  .stats { margin-right: 6px; color: var(--fg-subtle); font-variant-numeric: tabular-nums; }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 9px 0 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--bg-elevated);
  }
  .legend-dot { width: 9px; height: 9px; border: 1.5px solid var(--accent); border-radius: 50%; background: var(--accent-tint); }
  .legend-dot.current { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft-strong); }
  .legend-dot.outside { border-color: var(--graph-outside); background: color-mix(in srgb, var(--graph-outside) 25%, transparent); }
  .legend-dot.missing { border-color: var(--fg-subtle); border-style: dashed; background: transparent; }
  .legend-dot.folder { width: 12px; border-color: var(--border-strong); border-style: dashed; border-radius: 3px; background: var(--bg-elevated); }
  .btn.toggle[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-tint); color: var(--accent-text); }

  .relations-stage {
    min-height: 0;
    background-color: var(--bg);
    background-image: radial-gradient(var(--grid-dot) 1px, transparent 1.2px);
    background-size: 22px 22px;
    background-position: 11px 11px;
  }
  .relations-message {
    position: absolute;
    inset: 46px 0 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .message-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    max-width: 320px;
    padding: 24px 28px;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
    color: var(--fg-muted);
    font-size: var(--text-sm);
    text-align: center;
  }
  .message-card :global(svg) { margin-bottom: 4px; color: var(--accent); }
  .message-card strong { color: var(--fg); font-size: var(--text-base); }

  @media (max-width: 1100px) {
    .stats { display: none; }
  }
</style>
