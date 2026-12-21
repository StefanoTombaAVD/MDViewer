import mermaid from "mermaid";

let initializedTheme: string | null = null;
let counter = 0;

export function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Reads a (hex) color token from styles.css so diagrams match the app palette. */
function token(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = style.getPropertyValue(`--${name}`).trim();
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
}

function themeVariables(dark: boolean) {
  const style = getComputedStyle(document.documentElement);
  const fg = token(style, "fg", dark ? "#e6e8ee" : "#1a1d24");
  const muted = token(style, "fg-muted", dark ? "#9ba3b4" : "#5b6472");
  const surface = token(style, "bg-elevated", dark ? "#1d2027" : "#f8f9fb");
  const subtle = token(style, "bg-subtle", dark ? "#23262e" : "#f0f2f5");
  const border = token(style, "border-strong", dark ? "#3a3f4b" : "#cfd4dc");
  const accent = token(style, "accent", dark ? "#8189f8" : "#4f46e5");
  const tint = token(style, "accent-tint", dark ? "#262a4b" : "#eef0ff");
  const font = style.getPropertyValue("--font-ui").trim() || "system-ui, sans-serif";
  return {
    darkMode: dark,
    fontFamily: font,
    fontSize: "14px",
    background: surface,
    primaryColor: tint,
    primaryTextColor: fg,
    primaryBorderColor: accent,
    secondaryColor: subtle,
    secondaryTextColor: fg,
    secondaryBorderColor: border,
    tertiaryColor: surface,
    tertiaryTextColor: fg,
    tertiaryBorderColor: border,
    lineColor: muted,
    textColor: fg,
    mainBkg: tint,
    nodeBorder: accent,
    clusterBkg: subtle,
    clusterBorder: border,
    edgeLabelBackground: surface,
    titleColor: fg,
    noteBkgColor: subtle,
    noteTextColor: fg,
    noteBorderColor: border,
    actorBkg: tint,
    actorBorder: accent,
    actorTextColor: fg,
    signalColor: muted,
    signalTextColor: fg,
  };
}

function ensureInitialized() {
  const dark = prefersDark();
  const theme = dark ? "dark" : "light";
  if (initializedTheme === theme) return;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", themeVariables: themeVariables(dark) });
  initializedTheme = theme;
}

const sources = new WeakMap<Element, string>();

/** Original Mermaid source of a rendered `[data-mermaid]` block. */
export function mermaidSource(block: Element): string | undefined {
  return sources.get(block);
}

/** Renders `source` to an SVG string with a fresh id (used by the full-screen viewer). */
export async function renderMermaidSvg(source: string): Promise<string> {
  ensureInitialized();
  const id = `mermaid-${++counter}`;
  try {
    return (await mermaid.render(id, source)).svg;
  } finally {
    document.getElementById(`d${id}`)?.remove();
  }
}

/**
 * Renders every `[data-mermaid]` block inside `container`.
 * The SVG is placed in `.mermaid-viewport > .mermaid-canvas` so it can be zoomed and panned.
 * `isStale` lets the caller abort when a newer render has started.
 */
export async function renderMermaidBlocks(container: HTMLElement, isStale: () => boolean): Promise<void> {
  const blocks = Array.from(container.querySelectorAll<HTMLElement>("[data-mermaid]"));
  if (blocks.length === 0) return;
  ensureInitialized();

  for (const block of blocks) {
    if (isStale()) return;
    const source = block.textContent ?? "";
    const id = `mermaid-${++counter}`;
    try {
      const { svg, bindFunctions } = await mermaid.render(id, source);
      if (isStale()) return;
      const viewport = document.createElement("div");
      viewport.className = "mermaid-viewport";
      const canvas = document.createElement("div");
      canvas.className = "mermaid-canvas";
      canvas.innerHTML = svg;
      viewport.append(canvas);
      block.replaceChildren(viewport);
      block.classList.add("rendered");
      sources.set(block, source);
      bindFunctions?.(block);
    } catch (e) {
      if (isStale()) return;
      block.classList.add("error");
      const pre = document.createElement("pre");
      pre.textContent = source;
      const msg = document.createElement("div");
      msg.className = "mermaid-error";
      msg.textContent = `Errore Mermaid: ${e instanceof Error ? e.message : String(e)}`;
      block.replaceChildren(msg, pre);
    } finally {
      // mermaid leaves a temporary element in <body> when rendering fails
      document.getElementById(`d${id}`)?.remove();
    }
  }
}
