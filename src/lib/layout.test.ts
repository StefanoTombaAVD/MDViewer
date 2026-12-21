import { describe, expect, it } from "vitest";
import { bandedTreeLayout, computeLayout, layoutKey, PROGRESSIVE_NODES, type LayoutRequest } from "./layout";

function ring(count: number, folders = false): LayoutRequest {
  const nodes: LayoutRequest["nodes"] = [];
  if (folders) nodes.push({ id: "dir:a", w: 1, h: 1, folder: true }, { id: "dir:b", w: 1, h: 1, folder: true });
  for (let i = 0; i < count; i += 1) nodes.push({ id: `n${i}`, w: 60, h: 40, parent: folders ? (i % 2 ? "dir:a" : "dir:b") : undefined });
  const edges = Array.from({ length: count }, (_, i) => ({ source: `n${i}`, target: `n${(i + 1) % count}` }));
  return { algorithm: "fcose", nodes, edges };
}

describe("computeLayout", () => {
  it("positions every leaf node but not the folder boxes", () => {
    const positions = computeLayout(ring(12, true));
    expect(Object.keys(positions).sort()).toEqual(Array.from({ length: 12 }, (_, i) => `n${i}`).sort());
    for (const { x, y } of Object.values(positions)) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });

  it("lays out trees from the given root", () => {
    const positions = computeLayout({
      algorithm: "breadthfirst",
      nodes: ["r", "a", "b"].map((id) => ({ id, w: 80, h: 32 })),
      edges: [{ source: "r", target: "a" }, { source: "r", target: "b" }],
      roots: ["r"],
    });
    expect(positions.r.y).toBeLessThan(positions.a.y);
    expect(positions.a.y).toBe(positions.b.y);
  });

  it("reports a draft before refining large graphs only", () => {
    let drafts = 0;
    computeLayout(ring(10), () => (drafts += 1));
    expect(drafts).toBe(0);
    computeLayout(ring(PROGRESSIVE_NODES + 1), () => (drafts += 1));
    expect(drafts).toBe(1);
  });
});

describe("bandedTreeLayout", () => {
  it("keeps tree levels and gives each folder, nested ones included, its own column band", () => {
    const folders = [
      { id: "dir:a", w: 1, h: 1, folder: true },
      { id: "dir:a/x", parent: "dir:a", w: 1, h: 1, folder: true },
      { id: "dir:b", w: 1, h: 1, folder: true },
    ];
    const files = [
      { id: "r", parent: "dir:a" },
      { id: "c1", parent: "dir:b" },
      { id: "c2", parent: "dir:a/x" },
      { id: "c3", parent: "dir:a" },
      { id: "g1", parent: "dir:b" },
      { id: "g2", parent: "dir:a/x" },
    ].map((file) => ({ ...file, w: 80, h: 32 }));
    const request: LayoutRequest = {
      algorithm: "dagre",
      nodes: [...folders, ...files],
      edges: [
        { source: "r", target: "c1" },
        { source: "r", target: "c2" },
        { source: "r", target: "c3" },
        { source: "c1", target: "g1" },
        { source: "c2", target: "g2" },
      ],
      roots: ["r"],
    };
    const positions = bandedTreeLayout(request);
    expect(Object.keys(positions).sort()).toEqual(files.map((file) => file.id).sort());
    expect(new Set(["c1", "c2", "c3"].map((id) => positions[id].y)).size).toBe(1);
    expect(positions.r.y).toBeLessThan(positions.c1.y);
    expect(positions.c1.y).toBeLessThan(positions.g1.y);

    const span = (ids: string[]) => {
      const xs = ids.flatMap((id) => [positions[id].x - 40, positions[id].x + 40]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    const [aLeft, aRight] = span(["r", "c3", "c2", "g2"]);
    const [bLeft, bRight] = span(["c1", "g1"]);
    expect(aRight < bLeft || bRight < aLeft).toBe(true);
    const [xLeft, xRight] = span(["c2", "g2"]);
    const [ownLeft, ownRight] = span(["r", "c3"]);
    expect(xRight < ownLeft || ownRight < xLeft).toBe(true);
  });
});

describe("layoutKey", () => {
  it("changes with the structure of the graph", () => {
    const base = ring(5);
    expect(layoutKey(ring(5))).toBe(layoutKey(base));
    expect(layoutKey({ ...base, edges: base.edges.slice(1) })).not.toBe(layoutKey(base));
  });
});
