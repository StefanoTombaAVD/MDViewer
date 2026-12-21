<script lang="ts">
  import { onMount, tick } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { ask, open } from "@tauri-apps/plugin-dialog";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import type { Graph, WorkspaceInfo } from "./lib/api";
  import { api, errorMessage } from "./lib/api";
  import { hasScheme, relativePath, samePath } from "./lib/paths";
  import Editor from "./components/Editor.svelte";
  import Preview from "./components/Preview.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Relations from "./components/Relations.svelte";
  import Toast from "./components/Toast.svelte";

  type Mode = "edit" | "split" | "view" | "graph" | "tree";

  let workspace = $state<WorkspaceInfo | null>(null);
  let graph = $state<Graph | null>(null);
  let currentPath = $state<string | null>(null);
  let content = $state("");
  let savedContent = $state("");
  let mode = $state<Mode>("view");
  let sidebarWidth = $state(270);
  let toast = $state<{ text: string; kind: "notice" | "error" } | null>(null);
  let preview = $state<{ scrollToLine: (line: number) => void; scrollToAnchor: (id: string) => void }>();
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let resizing = false;
  let closingWithoutSave = false;
  let dirty = $derived(!!currentPath && content !== savedContent);
  let currentRelative = $derived(
    currentPath && workspace ? relativePath(workspace.root, currentPath) : ""
  );

  function notify(text: string, kind: "notice" | "error" = "notice") {
    clearTimeout(toastTimer);
    toast = { text, kind };
    toastTimer = setTimeout(() => (toast = null), kind === "error" ? 7000 : 4200);
  }

  async function confirmDiscard(): Promise<boolean> {
    if (!dirty) return true;
    return ask("Ci sono modifiche non salvate. Vuoi continuare senza salvarle?", {
      title: "Modifiche non salvate",
      kind: "warning",
    });
  }

  async function loadGraph() {
    graph = await api.linkGraph();
  }

  async function openFile(path: string): Promise<boolean> {
    if (samePath(path, currentPath)) return true;
    if (!(await confirmDiscard())) return false;
    try {
      const next = await api.readFile(path);
      currentPath = path;
      content = next;
      savedContent = next;
      return true;
    } catch (e) {
      notify(errorMessage(e), "error");
      return false;
    }
  }

  function preferredEntry(info: WorkspaceInfo): string | null {
    if (info.entry) return info.entry;
    const rootFiles = info.files
      .map((path) => ({ path, rel: relativePath(info.root, path).toLowerCase() }))
      .filter(({ rel }) => !rel.includes("/"));
    return (
      rootFiles.find(({ rel }) => rel === "readme.md" || rel === "readme.markdown")?.path ??
      rootFiles.find(({ rel }) => rel === "index.md" || rel === "index.markdown")?.path ??
      null
    );
  }

  async function openWorkspacePath(path: string, skipConfirmation = false) {
    if (!skipConfirmation && !(await confirmDiscard())) return;
    try {
      const info = await api.openWorkspace(path);
      workspace = info;
      currentPath = null;
      content = "";
      savedContent = "";
      const entry = preferredEntry(info);
      if (entry) {
        const next = await api.readFile(entry);
        currentPath = entry;
        content = next;
        savedContent = next;
      }
      await loadGraph();
      if (info.truncated) notify("La cartella contiene troppi file; sono stati mostrati i primi disponibili.");
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  }

  async function chooseFile() {
    if (dirty && !(await confirmDiscard())) return;
    const selected = await open({ multiple: false, directory: false, filters: [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "mkdn", "mdwn"] }] });
    if (typeof selected === "string") await openWorkspacePath(selected, true);
  }

  async function chooseFolder() {
    if (dirty && !(await confirmDiscard())) return;
    const selected = await open({ multiple: false, directory: true });
    if (typeof selected === "string") await openWorkspacePath(selected, true);
  }

  async function save() {
    if (!currentPath || !dirty) return;
    try {
      await api.writeFile(currentPath, content);
      savedContent = content;
      await loadGraph();
      notify("File salvato.");
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  }

  async function refresh() {
    if (!workspace) return;
    const previousPath = currentPath;
    try {
      const info = await api.refreshWorkspace();
      workspace = info;
      graph = await api.linkGraph();
      if (previousPath && info.files.some((path) => samePath(path, previousPath))) {
        if (!dirty) {
          const disk = await api.readFile(previousPath);
          if (disk !== content) {
            content = disk;
            savedContent = disk;
          }
        }
      } else if (!dirty) {
        currentPath = null;
        content = "";
        savedContent = "";
      }
      notify("Area di lavoro aggiornata.");
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  }

  async function handleExternalChange(changed: string[]) {
    if (!workspace) return;
    try {
      const info = await api.refreshWorkspace();
      workspace = info;
      graph = await api.linkGraph();
      if (!currentPath) return;
      if (!info.files.some((path) => samePath(path, currentPath))) {
        if (!dirty) {
          currentPath = null;
          content = "";
          savedContent = "";
        }
        return;
      }
      const touched = changed.length === 0 || changed.some((path) => samePath(path, currentPath));
      if (!touched) return;
      if (dirty) {
        notify("Il file è stato modificato esternamente.");
        return;
      }
      const disk = await api.readFile(currentPath);
      if (disk !== content) {
        content = disk;
        savedContent = disk;
        notify("Il file è stato aggiornato dal disco.");
      }
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  }

  function fragmentOf(href: string): string | null {
    const index = href.indexOf("#");
    return index >= 0 ? decodeURIComponentSafely(href.slice(index + 1)) : null;
  }

  function decodeURIComponentSafely(value: string) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  async function handleLink(href: string, wiki: boolean) {
    if (/^(https?:|mailto:)/i.test(href)) {
      try {
        await openUrl(href);
      } catch (e) {
        notify(errorMessage(e), "error");
      }
      return;
    }
    if (!currentPath) return;
    if (href.startsWith("#")) {
      preview?.scrollToAnchor(href.slice(1));
      return;
    }
    try {
      const resolved = await api.resolveLink(currentPath, href, wiki);
      if (resolved.status === "missing") {
        notify(`File non trovato: ${resolved.path}`);
      } else if (resolved.status === "other") {
        notify(hasScheme(href) ? `Tipo di link non supportato: ${href}` : `Impossibile risolvere il link: ${href}`);
      } else if (workspace?.files.some((path) => samePath(path, resolved.path))) {
        if (await openFile(resolved.path)) {
          await tick();
          const anchor = fragmentOf(href);
          if (anchor) setTimeout(() => preview?.scrollToAnchor(anchor), 180);
        }
      } else {
        const confirmed = await ask("Il collegamento punta a un file esterno all'area di lavoro. Vuoi aprirlo come nuova area di lavoro?", {
          title: "Apri file esterno",
          kind: "info",
        });
        if (confirmed) await openWorkspacePath(resolved.path);
      }
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  }

  async function openRelation(path: string) {
    const node = graph?.nodes.find((candidate) => samePath(candidate.id, path));
    if (node?.kind === "missing") return;
    if (workspace?.files.some((candidate) => samePath(candidate, path))) {
      if (await openFile(path)) mode = "view";
    } else if (node?.kind === "outside") {
      if (
        await ask("Il file è esterno all'area di lavoro. Vuoi aprirlo come nuova area di lavoro?", {
          title: "Apri file esterno",
          kind: "info",
        })
      ) {
        await openWorkspacePath(path);
        mode = "view";
      }
    }
  }

  function setMode(next: Mode) {
    mode = next;
  }

  function onResizeStart(event: PointerEvent) {
    if (!event.isPrimary) return;
    resizing = true;
    event.currentTarget && (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onResize(event: PointerEvent) {
    if (!resizing) return;
    sidebarWidth = Math.min(520, Math.max(190, event.clientX));
  }

  function onResizeEnd(event: PointerEvent) {
    if (!resizing) return;
    resizing = false;
    localStorage.setItem("mdviewer.sidebarWidth", String(sidebarWidth));
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  function onKeydown(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    if (event.key.toLowerCase() === "s") {
      event.preventDefault();
      void save();
    } else if (event.key.toLowerCase() === "o") {
      event.preventDefault();
      void (event.shiftKey ? chooseFolder() : chooseFile());
    } else if (!event.shiftKey && /^[1-5]$/.test(event.key)) {
      event.preventDefault();
      mode = (["edit", "split", "view", "graph", "tree"] as Mode[])[Number(event.key) - 1];
    }
  }

  $effect(() => {
    const name = workspace?.name ?? "MDViewer";
    const title = `${name}${dirty ? " •" : ""} — MDViewer`;
    void getCurrentWindow().setTitle(title).catch(() => {});
  });

  onMount(() => {
    const storedWidth = Number(localStorage.getItem("mdviewer.sidebarWidth"));
    if (Number.isFinite(storedWidth) && storedWidth >= 190) sidebarWidth = storedWidth;
    window.addEventListener("keydown", onKeydown);
    const windowHandle = getCurrentWindow();
    const webview = getCurrentWebview();
    let unlistenClose: (() => void) | undefined;
    let unlistenDrop: (() => void) | undefined;
    let unlistenChanged: (() => void) | undefined;

    windowHandle
      .onCloseRequested(async (event) => {
        if (!dirty || closingWithoutSave) return;
        event.preventDefault();
        if (await confirmDiscard()) {
          closingWithoutSave = true;
          await windowHandle.destroy();
        }
      })
      .then((stop) => (unlistenClose = stop));
    webview
      .onDragDropEvent((event) => {
        if (event.payload.type === "drop" && event.payload.paths.length) {
          void openWorkspacePath(event.payload.paths[0]);
        }
      })
      .then((stop) => (unlistenDrop = stop));
    listen<string[]>("workspace-changed", (event) => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void handleExternalChange(event.payload), 300);
    }).then((stop) => (unlistenChanged = stop));

    void (async () => {
      try {
        const initial = await api.initialPath();
        if (initial) await openWorkspacePath(initial, true);
      } catch (e) {
        notify(errorMessage(e), "error");
      }
    })();

    return () => {
      window.removeEventListener("keydown", onKeydown);
      unlistenClose?.();
      unlistenDrop?.();
      unlistenChanged?.();
      clearTimeout(refreshTimer);
      clearTimeout(toastTimer);
    };
  });
</script>

<div class="app-shell">
  <header class="app-toolbar">
    <div class="toolbar-group file-actions">
      <button onclick={chooseFile} title="Apri file (Ctrl+O)">Apri file</button>
      <button onclick={chooseFolder} title="Apri cartella (Ctrl+Maiusc+O)">Apri cartella</button>
      <button onclick={refresh} disabled={!workspace}>Aggiorna</button>
      <button onclick={save} disabled={!dirty} title="Salva (Ctrl+S)">Salva</button>
    </div>
    <div class="toolbar-group mode-switch" aria-label="Modalità documento">
      <button class:active={mode === "edit"} onclick={() => setMode("edit")}>Modifica</button>
      <button class:active={mode === "split"} onclick={() => setMode("split")}>Affiancato</button>
      <button class:active={mode === "view"} onclick={() => setMode("view")}>Anteprima</button>
    </div>
    <div class="toolbar-group relation-switch" aria-label="Modalità relazioni">
      <button class:active={mode === "graph"} onclick={() => setMode("graph")}>Grafo</button>
      <button class:active={mode === "tree"} onclick={() => setMode("tree")}>Albero</button>
    </div>
    <div class="current-file" title={currentPath ?? ""}>
      {#if currentPath}<span>{currentRelative}</span>{:else}<span>Nessun file aperto</span>{/if}
      {#if dirty}<i class="current-dirty" aria-label="Modifiche non salvate"></i>{/if}
    </div>
  </header>

  <div class="workspace-layout" style={`--sidebar-width: ${sidebarWidth}px`}>
    <Sidebar
      {workspace}
      {graph}
      {currentPath}
      dirtyPath={dirty ? currentPath : null}
      onopen={(path) =>
        void (workspace?.files.some((candidate) => samePath(candidate, path))
          ? openFile(path)
          : openRelation(path))}
      onopenfile={chooseFile}
      onopenfolder={chooseFolder}
    />
    <button
      class="sidebar-resizer"
      aria-label="Ridimensiona barra laterale"
      onpointerdown={onResizeStart}
      onpointermove={onResize}
      onpointerup={onResizeEnd}
      onpointercancel={onResizeEnd}
    ></button>
    <main class="main-area">
      {#if mode === "graph" || mode === "tree"}
        <Relations {graph} {currentPath} mode={mode} onopen={(path) => void openRelation(path)} />
      {:else if currentPath}
        <div class:split={mode === "split"} class="document-area" data-mode={mode}>
          {#if mode === "edit" || mode === "split"}
            <section class="editor-pane" aria-label="Editor Markdown">
              <Editor
                value={content}
                docKey={currentPath}
                onchange={(value) => (content = value)}
                ontopline={(line) => preview?.scrollToLine(line)}
              />
            </section>
          {/if}
          {#if mode === "view" || mode === "split"}
            <section class="preview-pane" aria-label="Anteprima Markdown">
              <Preview
                bind:this={preview}
                source={content}
                filePath={currentPath}
                root={workspace?.root ?? ""}
                onlink={(href, wiki) => void handleLink(href, wiki)}
                delay={mode === "split" ? 150 : 0}
              />
            </section>
          {/if}
        </div>
      {:else}
        <div class="main-empty-state">
          <h1>{workspace ? "Seleziona un file Markdown" : "Benvenuto in MDViewer"}</h1>
          <p>{workspace ? "Scegli un documento dalla barra laterale." : "Apri un file o una cartella per iniziare."}</p>
          {#if !workspace}
            <div class="empty-actions">
              <button onclick={chooseFile}>Apri file</button>
              <button onclick={chooseFolder}>Apri cartella</button>
            </div>
          {/if}
        </div>
      {/if}
    </main>
  </div>
</div>

{#if toast}
  <Toast text={toast.text} kind={toast.kind} onclose={() => (toast = null)} />
{/if}

<style>
  .app-shell { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; background: var(--bg); }
  .app-toolbar { display: flex; align-items: center; gap: .55rem; min-width: 0; padding: .45rem .6rem; border-bottom: 1px solid var(--border); overflow-x: auto; }
  .toolbar-group { display: inline-flex; flex-shrink: 0; }
  .toolbar-group button, .empty-actions button { border: 1px solid var(--border); background: var(--bg-elevated); }
  .toolbar-group button + button { margin-left: -1px; }
  .mode-switch button.active, .relation-switch button.active { color: var(--accent-fg); border-color: var(--accent); background: var(--accent); }
  .current-file { display: flex; align-items: center; gap: .35rem; min-width: 5rem; margin-left: auto; color: var(--fg-muted); font-size: .85rem; white-space: nowrap; overflow: hidden; }
  .current-file span { overflow: hidden; text-overflow: ellipsis; }
  .current-dirty { flex: 0 0 auto; width: .45rem; height: .45rem; border-radius: 50%; background: var(--accent); }
  .workspace-layout { display: grid; grid-template-columns: var(--sidebar-width) 5px minmax(0, 1fr); min-height: 0; }
  .sidebar-resizer { width: 5px; height: 100%; padding: 0; border: 0; border-left: 1px solid var(--border); border-right: 1px solid var(--border); background: var(--bg); cursor: col-resize; touch-action: none; }
  .main-area { min-width: 0; min-height: 0; overflow: hidden; }
  .document-area { display: grid; grid-template-columns: minmax(0, 1fr); height: 100%; min-height: 0; }
  .document-area.split { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .editor-pane, .preview-pane { min-width: 0; min-height: 0; }
  .split .editor-pane { border-right: 1px solid var(--border); }
  .main-empty-state { display: grid; place-content: center; height: 100%; padding: 2rem; text-align: center; color: var(--fg-muted); }
  .main-empty-state h1 { margin: 0 0 .4rem; color: var(--fg); }
  .empty-actions { display: flex; justify-content: center; gap: .5rem; margin-top: 1rem; }
</style>
