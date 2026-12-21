import mermaid from "mermaid";

let initializedTheme: string | null = null;
let counter = 0;

export function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function ensureInitialized() {
  const theme = prefersDark() ? "dark" : "default";
  if (initializedTheme === theme) return;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme });
  initializedTheme = theme;
}

/**
 * Renders every `[data-mermaid]` block inside `container`.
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
      block.innerHTML = svg;
      block.classList.add("rendered");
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
