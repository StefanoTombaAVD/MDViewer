import type { Graph, GraphEdge, GraphNode } from "./api";

/** Separator-insensitive key, so that `a\b.md` and `a/b.md` match (same rule as `samePath`). */
export const pathKey = (path: string): string => path.replace(/\\/g, "/");

export interface GraphIndex {
  nodeByKey: Map<string, GraphNode>;
  outgoing: Map<string, GraphEdge[]>;
  incoming: Map<string, GraphEdge[]>;
}

const indexes = new WeakMap<Graph, GraphIndex>();

/** Adjacency lists for `graph`, built once per graph object. */
export function graphIndex(graph: Graph): GraphIndex {
  let index = indexes.get(graph);
  if (index) return index;
  index = { nodeByKey: new Map(), outgoing: new Map(), incoming: new Map() };
  for (const node of graph.nodes) index.nodeByKey.set(pathKey(node.id), node);
  const push = (map: Map<string, GraphEdge[]>, key: string, edge: GraphEdge) => {
    const list = map.get(key);
    if (list) list.push(edge);
    else map.set(key, [edge]);
  };
  for (const edge of graph.edges) {
    push(index.outgoing, pathKey(edge.source), edge);
    push(index.incoming, pathKey(edge.target), edge);
  }
  indexes.set(graph, index);
  return index;
}

/** Keys of the nodes within `maxDepth` links (in either direction) of `start`. */
export function neighbourhood(graph: Graph, start: string, maxDepth: number): Set<string> {
  const { outgoing, incoming } = graphIndex(graph);
  const allowed = new Set<string>([pathKey(start)]);
  let frontier = [pathKey(start)];
  for (let hop = 0; hop < maxDepth && frontier.length > 0; hop += 1) {
    const next: string[] = [];
    for (const key of frontier) {
      for (const edge of outgoing.get(key) ?? []) next.push(pathKey(edge.target));
      for (const edge of incoming.get(key) ?? []) next.push(pathKey(edge.source));
    }
    frontier = [];
    for (const key of next) {
      if (allowed.has(key)) continue;
      allowed.add(key);
      frontier.push(key);
    }
  }
  return allowed;
}

/**
 * Breadth-first spanning tree of the links leaving (`out`) or reaching (`in`) `start`.
 * Edges are oriented from parent to child.
 */
export function linkTree(graph: Graph, start: string, direction: "out" | "in"): { keys: Set<string>; edges: GraphEdge[] } {
  const { outgoing, incoming } = graphIndex(graph);
  const adjacency = direction === "out" ? outgoing : incoming;
  const keys = new Set<string>([pathKey(start)]);
  const edges: GraphEdge[] = [];
  const queue = [pathKey(start)];
  for (let head = 0; head < queue.length; head += 1) {
    for (const edge of adjacency.get(queue[head]) ?? []) {
      const next = direction === "out" ? edge.target : edge.source;
      const key = pathKey(next);
      if (keys.has(key)) continue;
      keys.add(key);
      queue.push(key);
      edges.push(direction === "out" ? edge : { ...edge, source: edge.target, target: edge.source });
    }
  }
  return { keys, edges };
}
