import { describe, expect, it } from "vitest";
import type { Graph } from "./api";
import { linkTree, neighbourhood } from "./graphIndex";

const node = (id: string) => ({ id, label: id, rel: id, kind: "file" as const });
const edge = (source: string, target: string) => ({ source, target, count: 1 });

const graph: Graph = {
  nodes: ["C:\\w\\a.md", "C:\\w\\b.md", "C:\\w\\c.md", "C:\\w\\d.md"].map(node),
  edges: [edge("C:\\w\\a.md", "C:\\w\\b.md"), edge("C:\\w\\b.md", "C:\\w\\c.md"), edge("C:\\w\\d.md", "C:\\w\\a.md"), edge("C:\\w\\c.md", "C:\\w\\a.md")],
};

describe("neighbourhood", () => {
  it("follows links in both directions up to the given depth, ignoring separators", () => {
    expect([...neighbourhood(graph, "C:/w/a.md", 1)].sort()).toEqual(["C:/w/a.md", "C:/w/b.md", "C:/w/c.md", "C:/w/d.md"]);
    expect([...neighbourhood(graph, "C:/w/d.md", 1)].sort()).toEqual(["C:/w/a.md", "C:/w/d.md"]);
    expect(neighbourhood(graph, "C:/w/d.md", 2).size).toBe(4);
  });
});

describe("linkTree", () => {
  it("builds a breadth-first tree of outgoing links without revisiting nodes", () => {
    const { keys, edges } = linkTree(graph, "C:/w/a.md", "out");
    expect([...keys]).toEqual(["C:/w/a.md", "C:/w/b.md", "C:/w/c.md"]);
    expect(edges.map((e) => [e.source, e.target])).toEqual([
      ["C:\\w\\a.md", "C:\\w\\b.md"],
      ["C:\\w\\b.md", "C:\\w\\c.md"],
    ]);
  });

  it("orients incoming links from the current file towards their sources", () => {
    const { keys, edges } = linkTree(graph, "C:\\w\\a.md", "in");
    expect([...keys]).toEqual(["C:/w/a.md", "C:/w/d.md", "C:/w/c.md", "C:/w/b.md"]);
    expect(edges.map((e) => [e.source, e.target])).toEqual([
      ["C:\\w\\a.md", "C:\\w\\d.md"],
      ["C:\\w\\a.md", "C:\\w\\c.md"],
      ["C:\\w\\c.md", "C:\\w\\b.md"],
    ]);
  });
});
