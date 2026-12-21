import cytoscape from "cytoscape";
import type { LayoutOptions } from "cytoscape";
import fcose from "cytoscape-fcose";
import dagre from "cytoscape-dagre";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";

cytoscape.use(fcose);
cytoscape.use(dagre);

export interface LayoutNode {
  id: string;
  /** Size used by the layout, labels included (headless Cytoscape cannot measure text). */
  w: number;
  h: number;
  parent?: string;
  folder?: boolean;
}

export interface LayoutEdge {
  source: string;
  target: string;
}

export interface LayoutRequest {
  algorithm: "fcose" | "dagre" | "breadthfirst";
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  /** Root ids for `breadthfirst`. */
  roots?: string[];
}

export type Positions = Record<string, { x: number; y: number }>;

/** Above this many nodes the force-directed pass is shown progressively, after a quick draft. */
export const PROGRESSIVE_NODES = 150;
/**
 * Beyond these sizes only the spectral draft is computed: the force-directed refinement of fcose
 * runs at least 5·N iterations of O(N²) repulsion and would take minutes. With folder boxes the
 * repulsion only acts between siblings, so much larger graphs can still be refined.
 */
export const REFINE_LIMITS = {
  flat: { nodes: 600, edges: 2000 },
  grouped: { nodes: 1500, edges: 8000 },
};
/** dagre's compound support grows superlinearly (and can throw): larger folder trees use `bandedTreeLayout`. */
export const DAGRE_MAX_NODES = 150;

const RANK_SEP = 64;
const NODE_SEP = 28;

const FOLDER_PADDING = 18;

function fcoseOptions(quality: "draft" | "default", randomize: boolean): LayoutOptions {
  return {
    name: "fcose",
    quality,
    randomize,
    animate: false,
    fit: false,
    nodeDimensionsIncludeLabels: false,
    nodeRepulsion: () => 9000,
    idealEdgeLength: () => 90,
    edgeElasticity: () => 0.3,
    nestingFactor: 0.4,
    gravity: 0.3,
    gravityCompound: 1.2,
    tile: true,
    tilingPaddingVertical: FOLDER_PADDING,
    tilingPaddingHorizontal: FOLDER_PADDING,
  } as LayoutOptions;
}

interface Band {
  folder?: string;
  /** Leaves directly inside this folder, by level. */
  rows: Map<number, LayoutNode[]>;
  children: Band[];
  order: number;
  own: number;
  width: number;
}

/**
 * Layered layout for link trees with folder boxes: levels come from a breadth-first visit, and
 * every folder gets its own vertical band (nested like the folders), so boxes never overlap.
 * Runs in O((N + E) log N), unlike dagre's compound layout.
 */
export function bandedTreeLayout(request: LayoutRequest): Positions {
  const nodes = new Map(request.nodes.map((node) => [node.id, node]));
  const leaves = request.nodes.filter((node) => !node.folder);
  const children = new Map<string, string[]>();
  for (const edge of request.edges) {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) continue;
    const list = children.get(edge.source);
    if (list) list.push(edge.target);
    else children.set(edge.source, [edge.target]);
  }

  const level = new Map<string, number>();
  const order = new Map<string, number>();
  const visit = (start: string) => {
    if (level.has(start)) return;
    level.set(start, 0);
    order.set(start, order.size);
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      for (const next of children.get(id) ?? []) {
        if (level.has(next)) continue;
        level.set(next, level.get(id)! + 1);
        order.set(next, order.size);
        queue.push(next);
      }
    }
  };
  for (const root of request.roots ?? []) if (nodes.has(root) && !nodes.get(root)!.folder) visit(root);
  for (const leaf of leaves) visit(leaf.id);

  const bands = new Map<string | undefined, Band>();
  const band = (folder: string | undefined): Band => {
    let found = bands.get(folder);
    if (!found) {
      found = { folder, rows: new Map(), children: [], order: Infinity, own: 0, width: 0 };
      bands.set(folder, found);
      if (folder !== undefined) band(nodes.get(folder)?.parent).children.push(found);
    }
    return found;
  };
  for (const leaf of leaves) {
    const target = band(leaf.parent);
    const row = target.rows.get(level.get(leaf.id)!);
    if (row) row.push(leaf);
    else target.rows.set(level.get(leaf.id)!, [leaf]);
  }

  const rowWidth = (row: LayoutNode[]) => row.reduce((sum, node) => sum + node.w, 0) + NODE_SEP * (row.length - 1);
  const measure = (current: Band) => {
    for (const row of current.rows.values()) {
      row.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      current.own = Math.max(current.own, rowWidth(row));
      current.order = Math.min(current.order, order.get(row[0].id)!);
    }
    for (const child of current.children) {
      measure(child);
      current.order = Math.min(current.order, child.order);
    }
    current.children.sort((a, b) => a.order - b.order);
    const parts = [current.own, ...current.children.map((child) => child.width)].filter((width) => width > 0);
    const padding = current.folder === undefined ? 0 : 2 * FOLDER_PADDING;
    current.width = parts.reduce((sum, width) => sum + width, 0) + NODE_SEP * 2 * Math.max(0, parts.length - 1) + padding;
  };
  const root = band(undefined);
  measure(root);

  const result: Positions = {};
  const rowHeight = Math.max(1, ...leaves.map((leaf) => leaf.h));
  const place = (current: Band, left: number) => {
    let x = left + (current.folder === undefined ? 0 : FOLDER_PADDING);
    for (const [depth, row] of current.rows) {
      let cursor = x + (current.own - rowWidth(row)) / 2;
      for (const node of row) {
        result[node.id] = { x: cursor + node.w / 2, y: depth * (rowHeight + RANK_SEP) };
        cursor += node.w + NODE_SEP;
      }
    }
    if (current.own > 0) x += current.own + NODE_SEP * 2;
    for (const child of current.children) {
      if (child.width === 0) continue;
      place(child, x);
      x += child.width + NODE_SEP * 2;
    }
  };
  place(root, 0);
  return result;
}

interface ForceNode extends SimulationNodeDatum {
  id: string;
  radius: number;
}

/**
 * Barnes?Hut force simulation (O(N log N) per tick) seeded with a draft layout: used for flat graphs
 * too large for fcose's refinement, whose spectral draft alone leaves most nodes piled up.
 */
export function relaxLayout(request: LayoutRequest, draft: Positions): Positions {
  const sizes = new Map(request.nodes.map((node) => [node.id, node]));
  const ids = Object.keys(draft);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of ids) {
    const { x, y } = draft[id];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  // Spread the draft to roughly the final density, so the simulation starts from its shape.
  const scale = (Math.sqrt(ids.length) * 90) / Math.max(maxX - minX, maxY - minY, 1);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const nodes: ForceNode[] = ids.map((id) => {
    const size = sizes.get(id);
    return {
      id,
      x: (draft[id].x - cx) * scale,
      y: (draft[id].y - cy) * scale,
      radius: Math.max((size?.h ?? 30) / 2, (size?.w ?? 30) / 2.6),
    };
  });
  const known = new Set(ids);
  const links = request.edges
    .filter((edge) => edge.source !== edge.target && known.has(edge.source) && known.has(edge.target))
    .map((edge) => ({ source: edge.source, target: edge.target }));
  const simulation = forceSimulation(nodes)
    .force("link", forceLink<ForceNode, { source: string; target: string }>(links).id((node) => node.id).distance(90))
    .force("charge", forceManyBody<ForceNode>().strength(-240).theta(0.9).distanceMax(1200))
    .force("collide", forceCollide<ForceNode>((node) => node.radius + 4))
    .force("x", forceX<ForceNode>(0).strength(0.05))
    .force("y", forceY<ForceNode>(0).strength(0.05))
    .stop();
  // Fewer, coarser steps on very large graphs keep the worker time bounded.
  const ticks = Math.round(Math.min(300, Math.max(90, 300_000 / ids.length)));
  simulation.alphaDecay(1 - Math.pow(simulation.alphaMin(), 1 / ticks));
  simulation.tick(ticks);
  const result: Positions = {};
  for (const node of nodes) result[node.id] = { x: node.x ?? 0, y: node.y ?? 0 };
  return result;
}

/**
 * Computes node positions with a headless Cytoscape instance, so that it can run inside a Web Worker.
 * Only leaf nodes get a position: folder boxes are sized by Cytoscape from their children.
 * `onDraft` receives a quick, rough layout before a slower refinement starts.
 */
export function computeLayout(request: LayoutRequest, onDraft?: (positions: Positions) => void): Positions {
  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    elements: {
      nodes: request.nodes.map((node) => ({ data: { id: node.id, parent: node.parent, w: node.w, h: node.h } })),
      edges: request.edges.map((edge, index) => ({ data: { id: `e${index}`, source: edge.source, target: edge.target } })),
    },
    style: [
      { selector: "node", style: { width: "data(w)", height: "data(h)" } },
      { selector: ":parent", style: { padding: `${FOLDER_PADDING}px` } },
    ],
  });
  const positions = (): Positions => {
    const result: Positions = {};
    cy.nodes().forEach((node) => {
      if (node.isParent()) return;
      const { x, y } = node.position();
      result[node.id()] = { x, y };
    });
    return result;
  };

  const breadthfirst = () => {
    const roots = cy.collection();
    for (const id of request.roots ?? []) roots.merge(cy.getElementById(id));
    cy.layout({
      name: "breadthfirst",
      directed: true,
      roots: roots.nonempty() ? roots : undefined,
      spacingFactor: 1.1,
      animate: false,
      fit: false,
    } as LayoutOptions).run();
  };

  try {
    if (request.algorithm === "breadthfirst") {
      breadthfirst();
    } else if (request.algorithm === "dagre") {
      if (request.nodes.filter((node) => !node.folder).length > DAGRE_MAX_NODES) return bandedTreeLayout(request);
      try {
        cy.layout({ name: "dagre", rankDir: "TB", nodeSep: NODE_SEP, rankSep: RANK_SEP, edgeSep: 12, animate: false, fit: false } as LayoutOptions).run();
      } catch {
        // dagre can throw on some compound graphs ("Not possible to find intersection inside of the rectangle").
        return bandedTreeLayout(request);
      }
    } else {
      const folders = request.nodes.filter((node) => node.folder).length;
      const leaves = request.nodes.length - folders;
      const limits = folders > 0 ? REFINE_LIMITS.grouped : REFINE_LIMITS.flat;
      cy.layout(fcoseOptions("draft", true)).run();
      const refine = leaves <= limits.nodes && request.edges.length <= limits.edges;
      if (refine || folders === 0) {
        if (onDraft && leaves > PROGRESSIVE_NODES) onDraft(positions());
        if (!refine) return relaxLayout(request, positions());
        // Refining a spectral draft converges much faster than fcose's default randomized pass.
        cy.layout(fcoseOptions("default", false)).run();
      }
    }
    return positions();
  } catch {
    // Last resort, so that the view never stays stuck on its loading state.
    cy.layout({ name: "grid", avoidOverlap: true, animate: false, fit: false } as LayoutOptions).run();
    return positions();
  } finally {
    cy.destroy();
  }
}

/** Fast 53-bit string hash (cyrb53), used to key layout and scene caches. */
export function hashString(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function layoutKey(request: LayoutRequest): string {
  return `${request.algorithm}:${request.nodes.length}:${request.edges.length}:${hashString(JSON.stringify(request))}`;
}
