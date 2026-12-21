<script lang="ts">
  import type { Graph, WorkspaceInfo } from "../lib/api";
  import { basename, relativePath, samePath } from "../lib/paths";
  import Icon from "./Icon.svelte";
  import TreeItem from "./TreeItem.svelte";

  interface Props {
    workspace: WorkspaceInfo | null;
    graph: Graph | null;
    currentPath: string | null;
    dirtyPath: string | null;
    onopen: (path: string) => void;
    onopenfile: () => void;
    onopenfolder: () => void;
  }

  let { workspace, graph, currentPath, dirtyPath, onopen, onopenfile, onopenfolder }: Props = $props();
  let filter = $state("");
  let expanded = $state<Record<string, boolean>>({});
  let connectionsOpen = $state(true);
  let filteredFiles = $derived(
    workspace?.files.filter((path) => relativePath(workspace.root, path).toLowerCase().includes(filter.toLowerCase())) ?? []
  );
  let outgoing = $derived(graph?.edges.filter((edge) => samePath(edge.source, currentPath)) ?? []);
  let incoming = $derived(graph?.edges.filter((edge) => samePath(edge.target, currentPath)) ?? []);

  function toggle(path: string, currentlyOpen: boolean) {
    expanded[path] = !currentlyOpen;
  }

  function target(path: string) {
    return graph?.nodes.find((node) => samePath(node.id, path));
  }

  function parentOf(rel: string) {
    const index = rel.lastIndexOf("/");
    return index > 0 ? rel.slice(0, index) : "";
  }
</script>

<aside class="sidebar" aria-label="Barra laterale">
  {#if workspace}
    <header class="sidebar-header">
      <span class="workspace-icon">
        <Icon name={workspace.kind === "folder" ? "folder" : "file-text"} size={16} />
      </span>
      <div class="workspace-text">
        <strong class="workspace-name" title={workspace.root}>{workspace.name}</strong>
        <span class="workspace-kind">
          {workspace.kind === "folder" ? "Cartella" : "File singolo"} · {workspace.files.length} file
        </span>
      </div>
    </header>
    <div class="sidebar-search">
      <span class="search-icon"><Icon name="search" size={14} /></span>
      <input class="input" type="search" bind:value={filter} placeholder="Filtra file…" aria-label="Filtra file" />
    </div>
    <div class="section-label" aria-hidden="true">{filter ? "Risultati" : "File"}</div>
    <nav class="file-tree" aria-label="File disponibili">
      {#if filter}
        <ul class="flat-files">
          {#each filteredFiles as path}
            {@const rel = relativePath(workspace.root, path)}
            <li>
              <button class={["flat-file", samePath(path, currentPath) && "active"]} onclick={() => onopen(path)} title={path}>
                <Icon name="markdown" size={15} class="file-icon" />
                <span class="flat-text">
                  <span class="flat-name">{basename(rel)}</span>
                  {#if parentOf(rel)}<span class="flat-dir">{parentOf(rel)}</span>{/if}
                </span>
                {#if samePath(path, dirtyPath)}<span class="dirty-marker" title="Modifiche non salvate"></span>{/if}
              </button>
            </li>
          {:else}
            <li class="sidebar-empty">
              <Icon name="search" size={18} />
              <span>Nessun file trovato.</span>
            </li>
          {/each}
        </ul>
      {:else}
        <ul class="tree-root">
          {#each workspace.tree as node (node.path)}
            <TreeItem {node} {currentPath} {expanded} {onopen} ontoggle={toggle} {dirtyPath} />
          {/each}
        </ul>
      {/if}
    </nav>
    <section class={["connections", connectionsOpen && "open"]} aria-label="Collegamenti">
      <h2>
        <button class="connections-toggle" aria-expanded={connectionsOpen} onclick={() => (connectionsOpen = !connectionsOpen)}>
          <Icon name="chevron-right" size={13} class="toggle-chevron" />
          <Icon name="link" size={14} />
          <span>Collegamenti</span>
          <span class="badge">{outgoing.length + incoming.length}</span>
        </button>
      </h2>
      {#if connectionsOpen}
        <div class="connections-body">
          {#if !currentPath}
            <p class="muted">Apri un file per vedere i suoi collegamenti.</p>
          {:else}
            <div class="connection-group">
              <h3>
                <Icon name="arrow-out" size={13} />
                <span>In uscita</span>
                <span class="badge">{outgoing.length}</span>
              </h3>
              {#each outgoing as edge}
                {@const node = target(edge.target)}
                <button
                  class={["connection-link", node?.kind === "missing" && "is-missing", node?.kind === "outside" && "is-outside"]}
                  disabled={node?.kind === "missing"}
                  onclick={() => onopen(edge.target)}
                  title={node?.kind === "missing" ? `File mancante: ${edge.target}` : edge.target}
                >
                  <Icon name={node?.kind === "missing" ? "alert" : "file-text"} size={14} />
                  <span class={["connection-name", node?.kind === "missing" && "missing"]}>{node?.label ?? basename(edge.target)}</span>
                  {#if node?.kind === "outside"}<span class="tag">esterno</span>{/if}
                  {#if edge.count > 1}<span class="link-count" title={`${edge.count} link`}>×{edge.count}</span>{/if}
                </button>
              {:else}
                <p class="muted">Nessun link in uscita</p>
              {/each}
            </div>
            <div class="connection-group">
              <h3>
                <Icon name="arrow-in" size={13} />
                <span>In entrata</span>
                <span class="badge">{incoming.length}</span>
              </h3>
              {#each incoming as edge}
                {@const node = target(edge.source)}
                <button
                  class={["connection-link", node?.kind === "missing" && "is-missing"]}
                  disabled={node?.kind === "missing"}
                  onclick={() => onopen(edge.source)}
                  title={edge.source}
                >
                  <Icon name="file-text" size={14} />
                  <span class="connection-name">{node?.label ?? basename(edge.source)}</span>
                  {#if edge.count > 1}<span class="link-count" title={`${edge.count} link`}>×{edge.count}</span>{/if}
                </button>
              {:else}
                <p class="muted">Nessun link in entrata</p>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </section>
  {:else}
    <div class="sidebar-empty-workspace">
      <span class="empty-glyph"><Icon name="folder" size={22} strokeWidth={1.5} /></span>
      <strong>Nessuna area di lavoro</strong>
      <p>Apri un documento o una cartella Markdown.</p>
      <div class="empty-buttons">
        <button class="btn" onclick={onopenfile} title="Apri file (Ctrl+O)"><Icon name="file" size={15} />Apri file</button>
        <button class="btn" onclick={onopenfolder} title="Apri cartella (Ctrl+Maiusc+O)"><Icon name="folder-open" size={15} />Apri cartella</button>
      </div>
      <p class="drop-note"><Icon name="upload" size={14} />Trascina qui un file o una cartella</p>
    </div>
  {/if}
</aside>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    overflow: hidden;
    background: var(--bg-sidebar);
    font-size: var(--text-base);
  }

  .sidebar-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 14px 10px;
  }
  .workspace-icon {
    display: grid;
    place-items: center;
    flex: 0 0 30px;
    height: 30px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    color: var(--accent);
    box-shadow: var(--shadow-xs);
  }
  .workspace-text { display: flex; flex-direction: column; min-width: 0; }
  .workspace-name { overflow: hidden; font-size: 13.5px; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
  .workspace-kind { color: var(--fg-muted); font-size: var(--text-xs); }

  .sidebar-search { position: relative; padding: 0 10px 8px; }
  .sidebar-search .input { width: 100%; height: 30px; padding-left: 30px; background: var(--bg-control); }
  .search-icon { position: absolute; top: 8px; left: 20px; color: var(--fg-subtle); pointer-events: none; }
  .sidebar-search input::-webkit-search-cancel-button { cursor: pointer; }

  .section-label {
    padding: 6px 16px 4px;
    color: var(--fg-subtle);
    font-size: 10.5px;
    font-weight: 650;
    letter-spacing: .07em;
    text-transform: uppercase;
  }

  .file-tree { flex: 1 1 auto; min-height: 8rem; padding: 0 6px 10px; overflow: auto; }
  .tree-root, .flat-files { margin: 0; padding: 0; list-style: none; }

  .flat-file {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 40px;
    padding: 4px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    text-align: left;
    transition: background-color var(--duration) var(--ease);
  }
  .flat-file:hover { background: var(--bg-hover); }
  .flat-file.active { background: var(--accent-soft); color: var(--accent-text); }
  .flat-file.active::before {
    content: "";
    position: absolute;
    top: 7px;
    bottom: 7px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--accent);
  }
  .flat-file :global(.file-icon) { color: var(--fg-subtle); }
  .flat-file.active :global(.file-icon) { color: var(--accent); }
  .flat-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .flat-name, .flat-dir { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .flat-name { font-weight: 500; }
  .flat-dir { color: var(--fg-muted); font-size: var(--text-xs); }
  .dirty-marker {
    flex: 0 0 7px;
    height: 7px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--warning);
  }

  .sidebar-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 28px 12px;
    color: var(--fg-muted);
    font-size: var(--text-sm);
  }

  /* Connections */
  .connections {
    flex: 0 0 auto;
    max-height: 40%;
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--border);
    background: var(--bg-sidebar);
  }
  .connections h2, .connections h3, .connections p { margin: 0; }
  .connections h2 { font-size: inherit; }
  .connections-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 38px;
    padding: 0 12px 0 10px;
    border: 0;
    background: transparent;
    color: var(--fg);
    font-size: var(--text-sm);
    font-weight: 650;
    text-align: left;
  }
  .connections-toggle:hover { background: var(--bg-hover); }
  .connections-toggle :global(svg) { color: var(--fg-muted); }
  .connections-toggle :global(.toggle-chevron) { transition: transform var(--duration) var(--ease); }
  .open .connections-toggle :global(.toggle-chevron) { transform: rotate(90deg); }
  .connections-toggle .badge { margin-left: auto; }
  .connections-body { padding: 0 8px 12px; overflow: auto; }
  .connection-group + .connection-group { margin-top: 10px; }
  .connection-group h3 {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    color: var(--fg-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .connection-group h3 .badge { height: 16px; min-width: 16px; padding: 0 5px; font-size: 10px; }
  .connection-link {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 28px;
    padding: 0 8px 0 24px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    font-size: var(--text-sm);
    text-align: left;
    transition: background-color var(--duration) var(--ease), color var(--duration) var(--ease);
  }
  .connection-link :global(svg) { color: var(--fg-subtle); }
  .connection-link:hover:not(:disabled) { background: var(--bg-hover); color: var(--accent-text); }
  .connection-link:hover:not(:disabled) :global(svg) { color: var(--accent); }
  .connection-link:disabled { cursor: not-allowed; }
  .connection-link.is-missing :global(svg) { color: var(--danger); opacity: .8; }
  .connection-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .connection-name.missing { color: var(--fg-muted); text-decoration: line-through; text-decoration-color: var(--fg-subtle); }
  .tag {
    flex-shrink: 0;
    padding: 1px 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--graph-outside) 14%, transparent);
    color: var(--graph-outside);
    font-size: 10px;
    font-weight: 600;
  }
  .link-count { flex-shrink: 0; margin-left: auto; color: var(--fg-subtle); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .muted { padding: 2px 6px 2px 24px; color: var(--fg-subtle); font-size: var(--text-xs); }
  .connections-body > .muted { padding: 4px 6px; }

  /* Empty workspace */
  .sidebar-empty-workspace {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 100%;
    padding: 20px;
    text-align: center;
  }
  .sidebar-empty-workspace strong { font-size: 13.5px; }
  .sidebar-empty-workspace p { margin: 0; color: var(--fg-muted); font-size: var(--text-sm); }
  .empty-glyph {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-bottom: 6px;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    color: var(--fg-muted);
  }
  .empty-buttons { display: flex; flex-direction: column; gap: 6px; width: 100%; max-width: 200px; margin-top: 12px; }
  .empty-buttons .btn { width: 100%; justify-content: flex-start; }
  .sidebar-empty-workspace .drop-note {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 14px;
    color: var(--fg-subtle);
    font-size: var(--text-xs);
  }
</style>
