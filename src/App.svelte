<script lang="ts">
  import { onMount, tick } from "svelte";
  import { isTauri } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { ask, open } from "@tauri-apps/plugin-dialog";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import type { Graph, WorkspaceInfo } from "./lib/api";
  import { api, errorMessage } from "./lib/api";
  import { dirname, hasScheme, relativePath, samePath } from "./lib/paths";
  import { addRecent, loadRecents, removeRecent, saveRecents, type RecentItem } from "./lib/recents";
  import { shortcut, shortcutKeys } from "./lib/shortcuts";
  import { detectEol, fromLf, toLf, type Eol } from "./lib/text";
  import FileMenu from "./components/FileMenu.svelte";
  import Editor from "./components/Editor.svelte";
  import Preview from "./components/Preview.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Relations from "./components/Relations.svelte";
  import Toast from "./components/Toast.svelte";
  import Icon, { type IconName } from "./components/Icon.svelte";
  import Logo from "./components/Logo.svelte";

  type Mode = "edit" | "split" | "view" | "graph" | "tree";

  const documentModes: { id: Mode; label: string; icon: IconName; key: number }[] = [
    { id: "edit", label: "Modifica", icon: "edit", key: 1 },
    { id: "split", label: "Affiancato", icon: "columns", key: 2 },
    { id: "view", label: "Anteprima", icon: "eye", key: 3 },
  ];
  const relationModes: { id: Mode; label: string; icon: IconName; key: number }[] = [
    { id: "graph", label: "Grafo", icon: "graph", key: 4 },
    { id: "tree", label: "Albero", icon: "tree", key: 5 },
  ];

  let workspace = $state<WorkspaceInfo | null>(null);
  let graph = $state<Graph | null>(null);
  let currentPath = $state<string | null>(null);
  let content = $state("");
  let savedContent = $state("");
  /** Line ending of the file on disk; `content` always uses LF like the editor. */
  let eol: Eol = "\n";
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
  let crumbs = $derived(currentRelative ? currentRelative.split("/") : []);
  let dragActive = $state(false);
  let recents = $state<RecentItem[]>(loadRecents());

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

  /** Reads a file normalized to LF, so CodeMirror's normalization never marks it as modified. */
  async function readDocument(path: string): Promise<{ text: string; eol: Eol }> {
    const raw = await api.readFile(path);
    return { text: toLf(raw), eol: detectEol(raw) };
  }

  function loadDocument(path: string | null, doc: { text: string; eol: Eol } | null) {
    currentPath = path;
    content = doc?.text ?? "";
    savedContent = content;
    eol = doc?.eol ?? "\n";
  }

  async function openFile(path: string): Promise<boolean> {
    if (samePath(path, currentPath)) return true;
    if (!(await confirmDiscard())) return false;
    try {
      loadDocument(path, await readDocument(path));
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

  function updateRecents(items: RecentItem[]) {
    recents = items;
    saveRecents(items);
  }

  /** Returns whether the workspace was opened, even if loading its content failed afterwards. */
  async function openWorkspacePath(path: string, skipConfirmation = false): Promise<boolean> {
    if (!skipConfirmation && !(await confirmDiscard())) return false;
    let opened = false;
    try {
      const info = await api.openWorkspace(path);
      opened = true;
      // For single files `root` is the common folder of the linked files, not the file itself.
      updateRecents(addRecent(recents, { path: info.entry ?? info.root, kind: info.kind, name: info.name }));
      workspace = info;
      loadDocument(null, null);
      const entry = preferredEntry(info);
      if (entry) loadDocument(entry, await readDocument(entry));
      await loadGraph();
      if (info.truncated) notify("La cartella contiene troppi file; sono stati mostrati i primi disponibili.");
    } catch (e) {
      notify(errorMessage(e), "error");
    }
    return opened;
  }

  async function openRecent(item: RecentItem) {
    if (!(await confirmDiscard())) return;
    if (await openWorkspacePath(item.path, true)) return;
    const remove = await ask(`Impossibile aprire "${item.path}". Vuoi rimuoverlo dai recenti?`, {
      title: "Elemento non disponibile",
      kind: "warning",
    });
    if (remove) updateRecents(removeRecent(recents, item.path));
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
      await api.writeFile(currentPath, fromLf(content, eol));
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
          const disk = await readDocument(previousPath);
          if (disk.text !== content || disk.eol !== eol) loadDocument(previousPath, disk);
        }
      } else if (!dirty) {
        loadDocument(null, null);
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
        if (!dirty) loadDocument(null, null);
        return;
      }
      const touched = changed.length === 0 || changed.some((path) => samePath(path, currentPath));
      if (!touched) return;
      if (dirty) {
        notify("Il file è stato modificato esternamente.");
        return;
      }
      const path = currentPath;
      const disk = await readDocument(path);
      if (disk.text !== content) {
        loadDocument(path, disk);
        notify("Il file è stato aggiornato dal disco.");
      } else {
        eol = disk.eol;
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
    const title = workspace
      ? `${workspace.name}${dirty ? " •" : ""} — MDViewer`
      : "MDViewer";
    if (!isTauri()) {
      document.title = title;
      return;
    }
    void getCurrentWindow().setTitle(title).catch(() => {});
  });

  onMount(() => {
    const storedWidth = Number(localStorage.getItem("mdviewer.sidebarWidth"));
    if (Number.isFinite(storedWidth) && storedWidth >= 190) sidebarWidth = storedWidth;
    window.addEventListener("keydown", onKeydown);
    // Outside Tauri (e.g. plain browser during UI development) only the static UI is available.
    if (!isTauri()) {
      return () => {
        window.removeEventListener("keydown", onKeydown);
        clearTimeout(toastTimer);
      };
    }
    const windowHandle = getCurrentWindow();
    const webview = getCurrentWebview();
    let unlistenClose: (() => void) | undefined;
    let unlistenDrop: (() => void) | undefined;
    let unlistenChanged: (() => void) | undefined;
    let unlistenOpen: (() => void) | undefined;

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
        dragActive = event.payload.type === "enter" || event.payload.type === "over";
        if (event.payload.type === "drop" && event.payload.paths.length) {
          void openWorkspacePath(event.payload.paths[0]);
        }
      })
      .then((stop) => (unlistenDrop = stop));
    listen<string[]>("workspace-changed", (event) => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void handleExternalChange(event.payload), 300);
    }).then((stop) => (unlistenChanged = stop));

    const openPending = async () => {
      try {
        const path = await api.takePendingPath();
        if (path) await openWorkspacePath(path);
      } catch (e) {
        notify(errorMessage(e), "error");
      }
    };
    // Checked only once listening, so that a request arriving in between is not lost.
    listen("open-requested", () => void openPending())
      .then((stop) => (unlistenOpen = stop))
      .finally(() => void openPending());

    return () => {
      window.removeEventListener("keydown", onKeydown);
      unlistenClose?.();
      unlistenDrop?.();
      unlistenChanged?.();
      unlistenOpen?.();
      clearTimeout(refreshTimer);
      clearTimeout(toastTimer);
    };
  });
</script>

{#snippet keys(names: string[])}{#each shortcutKeys(...names) as key}<kbd>{key}</kbd>{/each}{/snippet}

<div class="app-shell">
  <header class="app-toolbar">
    <div class="toolbar-section toolbar-start">
      <div class="brand" title="MDViewer">
        <Logo size={22} />
      </div>
      <div class="toolbar-group">
        <FileMenu
          {recents}
          onopenfile={() => void chooseFile()}
          onopenfolder={() => void chooseFolder()}
          onopenrecent={(item) => void openRecent(item)}
          onclearrecents={() => updateRecents([])}
        />
        <button class="btn btn-ghost btn-icon" onclick={refresh} disabled={!workspace} title="Aggiorna area di lavoro" aria-label="Aggiorna area di lavoro">
          <Icon name="refresh" />
        </button>
      </div>
    </div>

    <nav class="current-file" aria-label="File corrente" title={currentPath ?? ""}>
      {#if currentPath}
        <Icon name="markdown" size={16} class="crumb-icon" />
        <ol class="crumbs">
          {#each crumbs as crumb, index}
            <li class={["crumb", index === crumbs.length - 1 && "crumb-current"]}>
              {#if index > 0}<Icon name="chevron-right" size={12} class="crumb-sep" />{/if}
              <span>{crumb}</span>
            </li>
          {/each}
        </ol>
        {#if dirty}
          <span class="current-dirty" title="Modifiche non salvate">
            <i aria-hidden="true"></i><span class="visually-hidden">Modifiche non salvate</span>
          </span>
        {/if}
      {:else}
        <span class="no-file">Nessun file aperto</span>
      {/if}
    </nav>

    <div class="toolbar-section toolbar-end">
      <div class="segmented mode-switch" role="group" aria-label="Modalità documento">
        {#each documentModes as item (item.id)}
          <button
            aria-pressed={mode === item.id}
            onclick={() => setMode(item.id)}
            title={`${item.label} (${shortcut("Mod", String(item.key))})`}
            aria-label={item.label}
          >
            <Icon name={item.icon} size={15} />
            <span class="btn-label">{item.label}</span>
          </button>
        {/each}
      </div>
      <div class="segmented relation-switch" role="group" aria-label="Modalità relazioni">
        {#each relationModes as item (item.id)}
          <button
            aria-pressed={mode === item.id}
            onclick={() => setMode(item.id)}
            title={`${item.label} (${shortcut("Mod", String(item.key))})`}
            aria-label={item.label}
          >
            <Icon name={item.icon} size={15} />
            <span class="btn-label">{item.label}</span>
          </button>
        {/each}
      </div>
      <span class="toolbar-divider" aria-hidden="true"></span>
      <button class="btn btn-primary save-button" onclick={save} disabled={!dirty} title={`Salva (${shortcut("Mod", "S")})`} aria-label="Salva">
        <Icon name="save" size={15} />
        <span class="btn-label">Salva</span>
      </button>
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
    />
    <button
      class="sidebar-resizer"
      aria-label="Ridimensiona barra laterale"
      title="Trascina per ridimensionare"
      onpointerdown={onResizeStart}
      onpointermove={onResize}
      onpointerup={onResizeEnd}
      onpointercancel={onResizeEnd}
    ></button>
    <main class="main-area">
      {#if mode === "graph" || mode === "tree"}
        <Relations {graph} {currentPath} mode={mode} onopen={(path) => void openRelation(path)} />
      {:else if currentPath}
        <div class={["document-area", mode === "split" && "split"]} data-mode={mode}>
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
      {:else if workspace}
        <div class="main-empty-state">
          <div class="empty-compact">
            <span class="empty-icon"><Icon name="file-text" size={26} strokeWidth={1.5} /></span>
            <h1>Seleziona un file Markdown</h1>
            <p>Scegli un documento dalla barra laterale per visualizzarlo.</p>
          </div>
        </div>
      {:else}
        <div class="main-empty-state">
          <div class="welcome-card">
            <Logo size={72} class="welcome-logo" />
            <h1>Benvenuto in MDViewer</h1>
            <p class="welcome-lead">Leggi, modifica ed esplora i collegamenti tra i tuoi documenti Markdown.</p>
            <div class="empty-actions">
              <button class="btn btn-primary btn-lg" onclick={chooseFolder}>
                <Icon name="folder-open" />
                Apri cartella
              </button>
              <button class="btn btn-lg" onclick={chooseFile}>
                <Icon name="file" />
                Apri file
              </button>
            </div>
            {#if recents.length}
              <section class="welcome-recents" aria-labelledby="welcome-recents-title">
                <h2 id="welcome-recents-title"><Icon name="clock" size={14} />Recenti</h2>
                <ul>
                  {#each recents.slice(0, 5) as item (item.path)}
                    <li>
                      <button class="recent-item" title={item.path} onclick={() => void openRecent(item)}>
                        <Icon name={item.kind === "folder" ? "folder" : "file-text"} />
                        <span class="recent-name">{item.name}</span>
                        <span class="recent-path">{dirname(item.path)}</span>
                      </button>
                    </li>
                  {/each}
                </ul>
              </section>
            {/if}
            <div class="drop-hint">
              <Icon name="upload" size={18} />
              <span>Trascina qui un file o una cartella</span>
            </div>
            <dl class="shortcuts">
              <div><dt>Apri file</dt><dd>{@render keys(["Mod", "O"])}</dd></div>
              <div><dt>Apri cartella</dt><dd>{@render keys(["Mod", "Shift", "O"])}</dd></div>
              <div><dt>Salva</dt><dd>{@render keys(["Mod", "S"])}</dd></div>
              <div><dt>Cambia modalità</dt><dd>{@render keys(["Mod", "1"])}–<kbd>5</kbd></dd></div>
            </dl>
          </div>
        </div>
      {/if}
    </main>
  </div>

  {#if dragActive}
    <div class="drop-overlay" aria-hidden="true">
      <div class="drop-card">
        <Icon name="upload" size={28} />
        <strong>Rilascia per aprire</strong>
        <span>File Markdown o cartella</span>
      </div>
    </div>
  {/if}
</div>

{#if toast}
  <Toast text={toast.text} kind={toast.kind} onclose={() => (toast = null)} />
{/if}

<style>
  .app-shell {
    position: relative;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
    background: var(--bg);
  }

  /* Toolbar */
  .app-toolbar {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    height: 48px;
    padding: 0 var(--space-3) 0 var(--space-3);
    border-bottom: 1px solid var(--border);
    background: var(--bg-toolbar);
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }
  .toolbar-section { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; }
  .toolbar-end { margin-left: auto; }
  .toolbar-group { display: inline-flex; align-items: center; gap: 2px; flex-shrink: 0; }
  .brand { display: grid; place-items: center; padding: 0 6px 0 2px; }
  .toolbar-divider { width: 1px; height: 20px; margin: 0 2px; background: var(--border); }
  .save-button { min-width: 82px; }

  .current-file {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 auto;
    justify-content: center;
    min-width: 6rem;
    color: var(--fg-muted);
    font-size: var(--text-sm);
    white-space: nowrap;
    overflow: hidden;
  }
  .current-file :global(.crumb-icon) { color: var(--fg-subtle); }
  .crumbs { display: flex; align-items: center; min-width: 0; margin: 0; padding: 0; list-style: none; overflow: hidden; }
  .crumb { display: flex; align-items: center; gap: 2px; min-width: 0; flex-shrink: 1; }
  .crumb span { overflow: hidden; text-overflow: ellipsis; }
  .crumb :global(.crumb-sep) { margin: 0 2px; color: var(--fg-subtle); }
  .crumb-current { flex-shrink: 0; max-width: 100%; color: var(--fg); font-weight: 600; }
  .no-file { color: var(--fg-subtle); }
  .current-dirty { display: inline-flex; align-items: center; padding: 3px; }
  .current-dirty i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--warning);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--warning) 22%, transparent);
  }

  @media (max-width: 1020px) {
    .segmented .btn-label { display: none; }
    .segmented button { padding: 0 8px; }
  }
  @media (max-width: 760px) {
    .save-button .btn-label { display: none; }
    .save-button { min-width: 0; width: var(--control-h); padding: 0; }
  }

  /* Layout */
  .workspace-layout { display: grid; grid-template-columns: var(--sidebar-width) 0 minmax(0, 1fr); min-height: 0; }
  .sidebar-resizer {
    position: relative;
    z-index: 5;
    width: 9px;
    height: 100%;
    margin-left: -5px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: col-resize;
    touch-action: none;
  }
  .sidebar-resizer::after {
    content: "";
    position: absolute;
    top: 0;
    bottom: 0;
    left: 4px;
    width: 1px;
    background: var(--border);
    transition: background-color var(--duration) var(--ease), width var(--duration) var(--ease), left var(--duration) var(--ease);
  }
  .sidebar-resizer:hover::after, .sidebar-resizer:active::after, .sidebar-resizer:focus-visible::after {
    left: 3px;
    width: 3px;
    background: var(--accent);
    transition-delay: 80ms;
  }
  .sidebar-resizer:focus-visible { outline: none; }

  .main-area { min-width: 0; min-height: 0; overflow: hidden; background: var(--bg); }
  .document-area { display: grid; grid-template-columns: minmax(0, 1fr); height: 100%; min-height: 0; }
  .document-area.split { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .editor-pane, .preview-pane { min-width: 0; min-height: 0; }
  .split .editor-pane { border-right: 1px solid var(--border); }
  .split .preview-pane { background: var(--bg); box-shadow: inset 1px 0 0 var(--bg-elevated); }

  /* Empty states */
  .main-empty-state {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
    height: 100%;
    padding: var(--space-6);
    overflow: auto;
    background:
      radial-gradient(circle at 50% 0%, var(--accent-soft), transparent 55%),
      var(--bg);
  }
  .welcome-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(100%, 480px);
    padding: 40px 40px 28px;
    border: 1px solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
    text-align: center;
    animation: rise 320ms var(--ease) both;
  }
  .welcome-card :global(.welcome-logo) { margin-bottom: var(--space-4); filter: drop-shadow(0 8px 18px rgb(79 70 229 / .3)); }
  .welcome-card h1, .empty-compact h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 650;
    letter-spacing: -.015em;
  }
  .welcome-lead { max-width: 340px; margin: 8px 0 0; color: var(--fg-muted); font-size: var(--text-base); line-height: 1.55; }
  .empty-actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-5); }
  .empty-actions .btn-primary :global(svg) { color: currentColor; }
  .welcome-recents { width: 100%; margin-top: var(--space-5); text-align: left; }
  .welcome-recents h2 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 4px;
    padding: 0 10px;
    color: var(--fg-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .welcome-recents ul { margin: 0; padding: 0; list-style: none; }
  .recent-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    font-size: var(--text-sm);
    text-align: left;
    transition: background-color var(--duration) var(--ease);
  }
  .recent-item:hover { background: var(--bg-hover); }
  .recent-item :global(svg) { color: var(--fg-muted); }
  .recent-name, .recent-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .recent-name { flex: 0 1 auto; max-width: 60%; font-weight: 500; }
  .recent-path { flex: 1 1 0; min-width: 0; color: var(--fg-subtle); font-size: var(--text-xs); text-align: right; }
  .drop-hint {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    width: 100%;
    margin-top: var(--space-5);
    padding: 14px;
    border: 1.5px dashed var(--border-strong);
    border-radius: var(--radius);
    color: var(--fg-muted);
    font-size: var(--text-sm);
  }
  .shortcuts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px 20px;
    width: 100%;
    margin: var(--space-5) 0 0;
    padding-top: var(--space-4);
    border-top: 1px solid var(--border);
    font-size: var(--text-xs);
  }
  .shortcuts div { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .shortcuts dt { color: var(--fg-muted); }
  .shortcuts dd { display: inline-flex; align-items: center; gap: 3px; margin: 0; color: var(--fg-subtle); }

  .empty-compact { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 360px; text-align: center; animation: rise 260ms var(--ease) both; }
  .empty-compact p { margin: 0; color: var(--fg-muted); }
  .empty-compact h1 { font-size: 18px; }
  .empty-icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    color: var(--accent);
    box-shadow: var(--shadow-sm);
  }

  /* Drag & drop overlay */
  .drop-overlay {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 24px;
    background: color-mix(in srgb, var(--bg) 70%, transparent);
    backdrop-filter: blur(3px);
    pointer-events: none;
    animation: fade 120ms var(--ease) both;
  }
  .drop-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: min(100%, 420px);
    padding: 36px;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-xl);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-lg);
    color: var(--accent);
  }
  .drop-card strong { color: var(--fg); font-size: 16px; }
  .drop-card span { color: var(--fg-muted); font-size: var(--text-sm); }

  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  @keyframes fade { from { opacity: 0; } }
</style>
