import { describe, expect, it } from "vitest";
import { folderChain, groupByFolder } from "./folders";

describe("folderChain", () => {
  it("lists every ancestor folder of a relative path", () => {
    expect(folderChain("docs/api/v1/index.md")).toEqual(["docs", "docs/api", "docs/api/v1"]);
    expect(folderChain("readme.md")).toEqual([]);
  });

  it("ignores absolute paths of files outside the workspace", () => {
    expect(folderChain("C:\\other\\notes.md")).toEqual([]);
    expect(folderChain("/home/me/notes.md")).toEqual([]);
  });
});

describe("groupByFolder", () => {
  it("creates nested folder boxes and assigns each file to its closest folder", () => {
    const { folders, parentOf } = groupByFolder([
      { id: "R/readme.md", rel: "readme.md", kind: "file" },
      { id: "R/docs/a.md", rel: "docs/a.md", kind: "file" },
      { id: "R/docs/api/b.md", rel: "docs/api/b.md", kind: "missing" },
      { id: "X/out.md", rel: "docs/out.md", kind: "outside" },
    ]);
    expect(folders).toEqual([
      { id: "dir:docs", path: "docs", label: "docs", parent: undefined },
      { id: "dir:docs/api", path: "docs/api", label: "api", parent: "dir:docs" },
    ]);
    expect(Object.fromEntries(parentOf)).toEqual({ "R/docs/a.md": "dir:docs", "R/docs/api/b.md": "dir:docs/api" });
  });
});
