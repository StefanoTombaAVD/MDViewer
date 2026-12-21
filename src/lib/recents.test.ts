import { describe, expect, it } from "vitest";
import { addRecent, MAX_RECENTS, parseRecents, removeRecent, type RecentItem } from "./recents";

const file = (path: string): RecentItem => ({ path, kind: "file", name: path });

describe("recents", () => {
  it("moves a reopened path to the top without duplicating it", () => {
    const items = [file("C:\\docs\\a.md"), file("C:\\docs\\b.md")];
    const result = addRecent(items, file("C:/docs/b.md"));
    expect(result.map((item) => item.path)).toEqual(["C:/docs/b.md", "C:\\docs\\a.md"]);
  });

  it("drops the oldest entry beyond the limit", () => {
    const full = Array.from({ length: MAX_RECENTS }, (_, i) => file(`/${i}.md`));
    const result = addRecent(full, file("/new.md"));
    expect(result).toHaveLength(MAX_RECENTS);
    expect(result[0].path).toBe("/new.md");
    expect(result.some((item) => item.path === `/${MAX_RECENTS - 1}.md`)).toBe(false);
  });

  it("removes only the given path", () => {
    expect(removeRecent([file("/a.md"), file("/b.md")], "/a.md")).toEqual([file("/b.md")]);
  });

  it("ignores corrupted data and keeps valid entries", () => {
    expect(parseRecents("{not json")).toEqual([]);
    expect(parseRecents('{"path":"/a.md"}')).toEqual([]);
    const mixed = [null, { path: "/x.md" }, { ...file("/y.md"), kind: "other" }, file("/ok.md")];
    expect(parseRecents(JSON.stringify(mixed))).toEqual([file("/ok.md")]);
  });
});
