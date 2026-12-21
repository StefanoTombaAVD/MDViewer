<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import cytoscape from "cytoscape";
  import type { Core, EdgeDefinition, NodeDefinition, StylesheetJson } from "cytoscape";
  import type { Graph, GraphEdge, GraphNode } from "../lib/api";
  import { groupByFolder } from "../lib/folders";
  import { linkTree, neighbourhood, pathKey } from "../lib/graphIndex";
  import { hashString, layoutKey, type LayoutRequest, type Positions } from "../lib/layout";
  import { requestLayout, type LayoutJob } from "../lib/layoutClient";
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
  /** A layout is being computed and nothing up to date is on screen yet. */
  let computing = $state(false);
  /** A draft layout is shown while the final one is being computed. */
  let refining = $state(false);

  /** Above this many elements, rendering trades some polish for speed. */
  const LARGE_ELEMENTS = 900;
  const HUGE_EDGES = 2500;

  function toggleGroupFolders() {
    groupFolders = !groupFolders;
    localStorage.setItem(GROUP_FOLDERS_KEY, String(groupFolders));
  }
  let palette: Record<string, string> = {};
  const PALETTE_TOKENS = ["fg", "fg-muted", "fg-subtle", "border", "border-strong", "accent", "accent-fg", "accent-text", "accent-tint", "bg", "bg-elevated", "graph-outside", "font-ui"];

  function cssColor(name: string, fallback: string): string {
    return palette[name] || fallback;
  }

  interface Selection {
    nodes: GraphNode[];
    edges: GraphEdge[];
  }

  function graphSelection(source: Graph): Selection {
    if (depth === "all" || !currentPath) return { nodes: source.nodes, edges: source.edges };
    const allowed = neighbourhood(source, currentPath, Number(depth));
    return {
      nodes: source.nodes.filter((node) => allowed.has(pathKey(node.id))),
      edges: source.edges.filter((edge) => allowed.has(pathKey(edge.source)) && allowed.has(pathKey(edge.target))),
    };
  }

  function treeSelection(source: Graph): Selection {
    if (!currentPath) return { nodes: [], edges: [] };
    const { keys, edges } = linkTree(source, currentPath, direction);
    return { nodes: source.nodes.filter((node) => keys.has(pathKey(node.id))), edges };
  }

  const labelWidths = new Map<string, number>();
  let measureContext: CanvasRenderingContext2D | null = null;
  function labelWidth(label: string, font: string): number {
    const cacheKey = `${font}\n${label}`;
    let width = labelWidths.get(cacheKey);
    if (width !== undefined) return width;
    measureContext ??= document.createElement("canvas").getContext("2d");
    if (measureContext) {
      measureContext.font = `600 12px ${font}`;
      width = measureContext.measureText(label).width;
    } else {
      width = label.length * 7;
    }
    labelWidths.set(cacheKey, width);
    return width;
  }

  function styles(large: boolean): StylesheetJson {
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
    const nodeTransition = large ? {} : { "transition-property": "opacity, border-color, border-width, background-color", "transition-duration": 150 };
    const edgeTransition = large ? {} : { "transition-property": "opacity, line-color, target-arrow-color", "transition-duration": 150 };

    const nodeBase = tree
      ? {
          shape: "round-rectangle",
          "corner-radius": 8,
          "text-valign": "center",
          "text-halign": "center",
          "text-max-width": "190px",
          "font-weight": 600,
        }
      : {
          shape: "ellipse",
          "text-valign": "bottom",
          "text-halign": "center",
          "text-margin-y": 6,
          "text-max-width": "150px",
          ...(large
            ? {}
            : {
                "text-background-color": bg,
                "text-background-opacity": 0.82,
                "text-background-padding": "2px",
                "text-background-shape": "round-rectangle",
              }),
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
          "min-zoomed-font-size": large ? 10 : 7,
          "background-color": tint,
          "border-width": 1.5,
          "border-color": accent,
          "border-opacity": 0.6,
          "overlay-opacity": 0,
          ...nodeTransition,
        },
      },
      // Only documents carry sizes: folder boxes are sized from their children.
      { selector: "node.doc", style: tree ? { width: "data(w)", height: 32 } : { width: "data(size)", height: "data(size)" } },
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
            : large
              ? { "curve-style": "straight" }
              : { "curve-style": "unbundled-bezier", "control-point-distances": [16], "control-point-weights": [0.5] }),
          "source-distance-from-node": 2,
          "target-distance-from-node": 3,
          opacity: 0.55,
          "overlay-opacity": 0,
          ...edgeTransition,
        },
      },
      { selector: "edge[count > 1]", style: { "line-color": muted, "target-arrow-color": muted, opacity: 0.7 } },
      { selector: "edge.hover-neighbour", style: { "line-color": accent, "target-arrow-color": accent, opacity: 1, "z-index": 9 } },
      { selector: "edge.dimmed", style: { opacity: 0.1 } },
    ] as StylesheetJson;
  }

  interface Scene {
    nodes: NodeDefinition[];
    edges: EdgeDefinition[];
    request: LayoutRequest;
    layoutKey: string;
    /** Identifies everything drawn except the highlighted current file. */
    key: string;
    large: boolean;
    huge: boolean;
  }

  function buildScene(source: Graph): Scene {
    const tree = mode === "tree";
    const selection = tree ? treeSelection(source) : graphSelection(source);
    const font = cssColor("font-ui", "system-ui, sans-serif");
    const degree = new Map<string, number>();
    for (const edge of selection.edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    }
    const grouping = groupFolders ? groupByFolder(selection.nodes) : { folders: [], parentOf: new Map<string, string>() };

    const layoutNodes: LayoutRequest["nodes"] = grouping.folders.map((folder) => ({ id: folder.id, parent: folder.parent, w: 1, h: 1, folder: true }));
    const nodes: NodeDefinition[] = grouping.folders.map((folder) => ({
      data: { id: folder.id, label: folder.label, rel: folder.path, kind: "folder", parent: folder.parent },
      classes: "folder",
    }));
    for (const node of selection.nodes) {
      const deg = degree.get(node.id) ?? 0;
      const parent = grouping.parentOf.get(node.id);
      const text = labelWidth(node.label, font);
      let w: number;
      let h: number;
      const data: Record<string, unknown> = { ...node, deg };
      if (parent) data.parent = parent;
      if (tree) {
        w = Math.round(Math.min(220, Math.max(64, text + 30)));
        h = 32;
        data.w = w;
      } else {
        const size = 16 + Math.min(deg, 10) * 2;
        data.size = size;
        // Room for the label drawn below the node.
        w = Math.round(Math.max(size, Math.min(150, text) + 8));
        h = size + 26;
      }
      layoutNodes.push({ id: node.id, parent, w, h });
      nodes.push({ data, classes: "doc" });
    }
    const edges: EdgeDefinition[] = selection.edges.map((edge) => ({
      data: { ...edge, id: `${encodeURIComponent(edge.source)}->${encodeURIComponent(edge.target)}` },
    }));

    const request: LayoutRequest = {
      algorithm: tree ? (grouping.folders.length > 0 ? "dagre" : "breadthfirst") : "fcose",
      nodes: layoutNodes,
      edges: selection.edges.map(({ source, target }) => ({ source, target })),
      roots: tree && selection.nodes.length > 0 ? [selection.nodes.find((node) => pathKey(node.id) === pathKey(currentPath ?? ""))?.id ?? ""] : undefined,
    };
    const large = nodes.length + edges.length > LARGE_ELEMENTS;
    const key = layoutKey(request);
    const look = hashString(
      JSON.stringify([mode, large, palette, selection.nodes.map((node) => [node.label, node.kind]), selection.edges.map((edge) => edge.count)])
    );
    return { nodes, edges, request, layoutKey: key, key: `${key}|${look}`, large, huge: edges.length > HUGE_EDGES };
  }

  let job: LayoutJob | null = null;
  let drawnKey = "";
  let drawToken = 0;
  /** The user panned or zoomed: a refined layout must not reset their view. */
  let userMoved = false;

  function markCurrent() {
    if (!cy) return;
    const key = currentPath ? pathKey(currentPath) : null;
    cy.batch(() => {
      cy!.nodes(".current").removeClass("current");
      if (key) cy!.nodes(".doc").filter((node) => pathKey(node.id()) === key).addClass("current");
    });
  }

  function clear() {
    cy?.destroy();
    cy = undefined;
    drawnKey = "";
    stats = { nodes: 0, edges: 0 };
    computing = false;
    refining = false;
  }

  function mount(scene: Scene, positions: Positions) {
    cy?.destroy();
    const nodes = scene.nodes.map((node) => {
      const position = positions[node.data.id ?? ""];
      return position ? { ...node, position: { ...position } } : node;
    });
    cy = cytoscape({
      container: host,
      elements: { nodes, edges: scene.edges },
      style: styles(scene.large),
      layout: { name: "preset", fit: false },
      autounselectify: true,
      boxSelectionEnabled: false,
      // Low enough for "Adatta" to show large folders whole.
      minZoom: 0.03,
      maxZoom: 1.25,
      wheelSensitivity: 0.3,
      textureOnViewport: scene.large,
      hideEdgesOnViewport: scene.huge,
      motionBlur: false,
      pixelRatio: scene.huge ? 1 : "auto",
    });
    cy.fit(undefined, 48);
    cy.maxZoom(3);
    drawnKey = scene.key;
    userMoved = false;
    markCurrent();
    stats = { nodes: scene.nodes.length - cy.nodes(".folder").length, edges: scene.edges.length };

    cy.on("tap", "node.doc", (event) => {
      if (event.target.data("kind") !== "missing") onopen(event.target.id());
    });
    cy.on("mouseover", "node.doc", (event) => {
      const neighbourhood = event.target.closedNeighborhood();
      cy!.batch(() => {
        cy!.elements().not(".folder").addClass("dimmed");
        neighbourhood.removeClass("dimmed").addClass("hover-neighbour");
      });
      host.style.cursor = event.target.data("kind") === "missing" ? "not-allowed" : "pointer";
    });
    cy.on("mouseout", "node.doc", () => {
      cy?.batch(() => cy!.elements(".dimmed, .hover-neighbour").removeClass("dimmed hover-neighbour"));
      host.style.cursor = "";
    });
  }

  function applyRefined(scene: Scene, positions: Positions) {
    if (!cy) return;
    const fitView = !userMoved;
    if (fitView) cy.maxZoom(1.25);
    cy.nodes(".doc")
      .layout({
        name: "preset",
        positions: (node: cytoscape.NodeSingular) => positions[node.id()] ?? node.position(),
        fit: fitView,
        padding: 48,
        animate: !scene.large,
        animationDuration: 320,
        animationEasing: "ease-out-cubic",
      } as cytoscape.LayoutOptions)
      .run();
    cy.maxZoom(3);
  }

  function draw() {
    const token = ++drawToken;
    job?.cancel();
    job = null;
    if (!host) return;
    if (!graph || graph.nodes.length === 0) return clear();
    const scene = buildScene(graph);
    if (scene.nodes.length === 0) return clear();
    if (cy && scene.key === drawnKey) {
      // Same diagram (e.g. graph reloaded after a save, or another file opened in the full graph).
      markCurrent();
      return;
    }
    computing = true;
    refining = false;
    let shown = false;
    job = requestLayout(scene.layoutKey, scene.request, (positions, final) => {
      if (token !== drawToken) return;
      if (shown) applyRefined(scene, positions);
      else mount(scene, positions);
      shown = true;
      computing = false;
      refining = !final;
      if (final) job = null;
    });
  }

  function fit() {
    if (!cy) return;
    cy.animate({ fit: { eles: cy.elements(), padding: 40 } }, { duration: 260, easing: "ease-out-cubic" });
  }

  function readPalette() {
    const style = getComputedStyle(document.documentElement);
    palette = Object.fromEntries(PALETTE_TOKENS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
  }

  $effect(() => {
    void graph;
    void currentPath;
    void mode;
    void depth;
    void direction;
    void groupFolders;
    untrack(draw);
  });

  $effect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onThemeChange = () => {
      readPalette();
      labelWidths.clear();
      draw();
    };
    media.addEventListener("change", onThemeChange);
    return () => media.removeEventListener("change", onThemeChange);
  });

  $effect(() => {
    const onUserMove = () => (userMoved = true);
    host.addEventListener("wheel", onUserMove, { passive: true });
    host.addEventListener("pointerdown", onUserMove);
    return () => {
      host.removeEventListener("wheel", onUserMove);
      host.removeEventListener("pointerdown", onUserMove);
    };
  });

  readPalette();

  onDestroy(() => {
    drawToken += 1;
    job?.cancel();
    cy?.destroy();
    cy = undefined;
  });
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
  {#if computing}
    <div class="relations-loading" role="status">
      <span class="spinner" aria-hidden="true"></span>Calcolo del layout…
    </div>
  {:else if refining}
    <div class="relations-refining" role="status">
      <span class="spinner" aria-hidden="true"></span>Ottimizzazione del layout…
    </div>
  {/if}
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
  .relations-loading {
    position: absolute;
    inset: 46px 0 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: color-mix(in srgb, var(--bg) 55%, transparent);
    color: var(--fg-muted);
    font-size: var(--text-sm);
    pointer-events: none;
    opacity: 0;
    animation: relations-fade-in 160ms ease-out 180ms forwards;
  }
  .relations-refining {
    position: absolute;
    right: 14px;
    bottom: 14px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 11px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
    color: var(--fg-muted);
    font-size: var(--text-xs);
    pointer-events: none;
  }
  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid var(--border-strong);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: relations-spin 0.8s linear infinite;
  }
  @keyframes relations-spin { to { transform: rotate(360deg); } }
  @keyframes relations-fade-in { to { opacity: 1; } }
  .message-card :global(svg) { margin-bottom: 4px; color: var(--accent); }
  .message-card strong { color: var(--fg); font-size: var(--text-base); }

  @media (max-width: 1100px) {
    .stats { display: none; }
  }
</style>
