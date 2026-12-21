import { describe, expect, it } from "vitest";
import {
  basename,
  dirname,
  hasScheme,
  isAbsolutePath,
  relativePath,
  resolvePath,
  samePath,
} from "./paths";

describe("resolvePath", () => {
  it("resolves relative links against a Windows directory", () => {
    expect(resolvePath("C:\\docs", "img\\a.png")).toBe("C:\\docs\\img\\a.png");
    expect(resolvePath("C:\\docs", "./img/a.png")).toBe("C:\\docs\\img\\a.png");
  });

  it("resolves relative links against a POSIX directory", () => {
    expect(resolvePath("/home/u/docs", "img/a.png")).toBe("/home/u/docs/img/a.png");
    expect(resolvePath("/home/u/docs", "./a.md")).toBe("/home/u/docs/a.md");
  });

  it("collapses `..` segments that stay inside the tree", () => {
    expect(resolvePath("C:\\docs\\sub", "../a.md")).toBe("C:\\docs\\a.md");
    expect(resolvePath("/home/u/docs/sub", "../a.md")).toBe("/home/u/docs/a.md");
  });

  it("never climbs above the drive letter on Windows", () => {
    expect(resolvePath("C:\\docs", "..\\..\\..\\x.md")).toBe("C:\\x.md");
  });

  it("never climbs above the filesystem root on POSIX", () => {
    expect(resolvePath("/home/u", "../../../etc/x.md")).toBe("/etc/x.md");
  });

  it("resolves root-relative links against the workspace root", () => {
    expect(resolvePath("C:\\docs\\sub", "/img.png", "C:\\docs")).toBe("C:\\docs\\img.png");
    expect(resolvePath("/home/u/docs/sub", "/img.png", "/home/u/docs")).toBe("/home/u/docs/img.png");
  });

  it("keeps UNC prefixes and resolves inside them", () => {
    expect(resolvePath("\\\\server\\share\\docs", "a\\b.md")).toBe("\\\\server\\share\\docs\\a\\b.md");
    expect(resolvePath("\\\\server\\share\\docs", "..\\..\\..\\x.md")).toBe("\\\\server\\share\\x.md");
    expect(resolvePath("\\\\server\\share\\docs", "/img.png", "\\\\server\\share\\docs")).toBe(
      "\\\\server\\share\\docs\\img.png",
    );
  });

  it("returns absolute Windows and UNC paths unchanged", () => {
    expect(resolvePath("C:\\docs", "D:\\other\\x.md")).toBe("D:\\other\\x.md");
    expect(resolvePath("C:\\docs", "\\\\server\\share\\x")).toBe("\\\\server\\share\\x");
  });
});

describe("hasScheme", () => {
  it("detects URL schemes", () => {
    expect(hasScheme("http://example.com")).toBe(true);
    expect(hasScheme("mailto:a@b.c")).toBe(true);
    expect(hasScheme("data:image/png;base64,AAA")).toBe(true);
  });

  it("does not treat Windows drive letters or relative paths as schemes", () => {
    expect(hasScheme("C:\\docs\\a.md")).toBe(false);
    expect(hasScheme("C:/docs/a.md")).toBe(false);
    expect(hasScheme("docs/a:b.md")).toBe(false);
    expect(hasScheme("#section")).toBe(false);
  });
});

describe("isAbsolutePath", () => {
  it("recognises drive, UNC and POSIX absolute paths", () => {
    expect(isAbsolutePath("C:\\docs")).toBe(true);
    expect(isAbsolutePath("C:/docs")).toBe(true);
    expect(isAbsolutePath("\\\\server\\share")).toBe(true);
    expect(isAbsolutePath("/home/u")).toBe(true);
    expect(isAbsolutePath("docs/a.md")).toBe(false);
    expect(isAbsolutePath("C:")).toBe(false);
  });
});

describe("relativePath", () => {
  it("strips the root regardless of case and separator style", () => {
    expect(relativePath("C:\\Docs", "c:\\docs\\sub\\a.md")).toBe("sub/a.md");
    expect(relativePath("C:\\docs\\", "C:\\docs\\a.md")).toBe("a.md");
  });

  it("returns the normalised path when it is not under the root", () => {
    expect(relativePath("C:\\docs", "C:\\docsbackup\\a.md")).toBe("C:/docsbackup/a.md");
  });
});

describe("samePath", () => {
  it("ignores the difference between / and \\ separators", () => {
    expect(samePath("C:\\docs\\a.md", "C:/docs/a.md")).toBe(true);
  });

  it("is false for different files or missing values", () => {
    expect(samePath("C:\\docs\\a.md", "C:\\docs\\b.md")).toBe(false);
    expect(samePath(null, "C:\\docs\\a.md")).toBe(false);
    expect(samePath(undefined, undefined)).toBe(false);
  });
});

describe("basename and dirname", () => {
  it("split both Windows and POSIX paths", () => {
    expect(basename("C:\\docs\\a.md")).toBe("a.md");
    expect(basename("/home/u/a.md")).toBe("a.md");
    expect(dirname("C:\\docs\\a.md")).toBe("C:\\docs");
    expect(dirname("/home/u/a.md")).toBe("/home/u");
  });
});
