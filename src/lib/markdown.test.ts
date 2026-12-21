import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("renderMarkdown wiki links", () => {
  it("renders [[target]] with the target as label", () => {
    const link = parse(renderMarkdown("See [[Guide]].")).querySelector("a.wikilink");
    expect(link?.getAttribute("data-wikilink")).toBe("Guide");
    expect(link?.textContent).toBe("Guide");
  });

  it("uses the alias after the pipe as label and the target as data", () => {
    const link = parse(renderMarkdown("[[docs/Guide|the guide]]")).querySelector("a.wikilink");
    expect(link?.getAttribute("data-wikilink")).toBe("docs/Guide");
    expect(link?.textContent).toBe("the guide");
  });

  it("does not create wiki links inside inline code or fenced code", () => {
    const html = renderMarkdown("Use `[[Guide]]` here.\n\n```\n[[Guide]]\n```\n");
    expect(html).not.toContain("wikilink");
    expect(html).toContain("[[Guide]]");
  });
});

describe("renderMarkdown mermaid blocks", () => {
  it("emits a mermaid placeholder with escaped source", () => {
    const html = renderMarkdown("```mermaid\nA-->B\n<script>alert(1)</script>\n```");
    const block = parse(html).querySelector("div.mermaid-block[data-mermaid]");
    expect(block).not.toBeNull();
    expect(block?.textContent).toBe("A-->B\n<script>alert(1)</script>\n");
    expect(html).not.toContain("<script");
  });

  it("records the source line of the fence", () => {
    const block = parse(renderMarkdown("# Title\n\n```mermaid\ngraph TD\n```")).querySelector("[data-mermaid]");
    expect(block?.getAttribute("data-line")).toBe("2");
  });
});

describe("renderMarkdown source lines and headings", () => {
  it("adds data-line to top-level blocks only", () => {
    const doc = parse(renderMarkdown("# Title\n\nParagraph\n\n- item\n- other"));
    expect(doc.querySelector("h1")?.getAttribute("data-line")).toBe("0");
    expect(doc.querySelector("p")?.getAttribute("data-line")).toBe("2");
    expect(doc.querySelector("ul")?.getAttribute("data-line")).toBe("4");
    expect(doc.querySelector("li")?.hasAttribute("data-line")).toBe(false);
  });

  it("gives headings slugified ids and keeps them unique", () => {
    const doc = parse(renderMarkdown("## Hello World\n\n## Hello World"));
    const ids = [...doc.querySelectorAll("h2")].map((h) => h.id);
    expect(ids).toEqual(["hello-world", "hello-world-1"]);
  });
});

describe("renderMarkdown task lists", () => {
  it("renders checkboxes reflecting the task state", () => {
    const doc = parse(renderMarkdown("- [ ] todo\n- [x] done"));
    const boxes = [...doc.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([false, true]);
  });
});

describe("renderMarkdown code highlighting", () => {
  it("highlights known languages", () => {
    const html = renderMarkdown("```js\nconst x = 1;\n```");
    expect(html).toContain("language-js");
    expect(html).toContain("hljs-keyword");
  });

  it("renders unknown languages as plain escaped text", () => {
    const html = renderMarkdown("```nosuchlang\n<b>x</b>\n```");
    expect(html).not.toContain("hljs-");
    expect(parse(html).querySelector("pre code")?.textContent).toBe("<b>x</b>\n");
  });
});

describe("renderMarkdown sanitization", () => {
  it("removes script elements", () => {
    const html = renderMarkdown('before<script>alert("x")</script>after');
    expect(html).not.toContain("<script");
    expect(html).toContain("before");
  });

  it("removes inline event handlers", () => {
    const img = parse(renderMarkdown('<img src="x.png" onerror="alert(1)">')).querySelector("img");
    expect(img?.hasAttribute("onerror")).toBe(false);
  });

  it("removes javascript: hrefs from raw HTML", () => {
    const html = renderMarkdown('<a href="javascript:alert(1)">click</a>');
    expect(html).not.toContain("javascript:");
  });

  it("does not render markdown links with javascript: destinations", () => {
    expect(parse(renderMarkdown("[click](javascript:alert(1))")).querySelector("a")).toBeNull();
  });

  it("strips forms and buttons", () => {
    const html = renderMarkdown('<form action="/x"><button>Send</button></form>');
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
});

describe("renderMarkdown links and tables", () => {
  it("turns bare URLs into links", () => {
    const link = parse(renderMarkdown("Visit https://example.com/docs now")).querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://example.com/docs");
  });

  it("renders GFM tables", () => {
    const doc = parse(renderMarkdown("| a | b |\n|---|---|\n| 1 | 2 |"));
    expect(doc.querySelector("table")).not.toBeNull();
    expect([...doc.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["1", "2"]);
  });
});
