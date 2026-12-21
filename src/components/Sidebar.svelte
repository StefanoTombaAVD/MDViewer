<script lang="ts">
  import type { Graph, WorkspaceInfo } from "../lib/api";
  import { basename, relativePath, samePath } from "../lib/paths";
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
</script>

<aside class="sidebar">
  {#if workspace}
    <header class="sidebar-header">
      <strong class="workspace-name" title={workspace.root}>{workspace.name}</strong>
      <span class="workspace-kind">{workspace.kind === "folder" ? "Cartella" : "File singolo"}</span>
    </header>
    <div class="sidebar-search">
      <input type="search" bind:value={filter} placeholder="Filtra file…" aria-label="Filtra file" />
    </div>
    <nav class="file-tree" aria-label="File disponibili">
      {#if filter}
        <ul class="flat-files">
          {#each filteredFiles as path}
            <li>
              <button class:active={samePath(path, currentPath)} class="flat-file" onclick={() => onopen(path)} title={path}>
                <span>{relativePath(workspace.root, path)}</span>
                {#if samePath(path, dirtyPath)}<span class="dirty-marker">●</span>{/if}
              </button>
            </li>
          {:else}
            <li class="sidebar-empty">Nessun file trovato.</li>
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
    <section class="connections">
      <h2>Collegamenti</h2>
      <div class="connection-group">
        <h3>Link in uscita</h3>
        {#each outgoing as edge}
          {@const node = target(edge.target)}
          <button class="connection-link" disabled={node?.kind === "missing"} onclick={() => onopen(edge.target)} title={edge.target}>
            <span class:missing={node?.kind === "missing"}>{node?.label ?? basename(edge.target)}</span>
            {#if edge.count > 1}<span class="link-count">{edge.count}</span>{/if}
          </button>
        {:else}
          <p class="muted">Nessuno</p>
        {/each}
      </div>
      <div class="connection-group">
        <h3>Link in entrata</h3>
        {#each incoming as edge}
          {@const node = target(edge.source)}
          <button class="connection-link" disabled={node?.kind === "missing"} onclick={() => onopen(edge.source)} title={edge.source}>
            <span>{node?.label ?? basename(edge.source)}</span>
            {#if edge.count > 1}<span class="link-count">{edge.count}</span>{/if}
          </button>
        {:else}
          <p class="muted">Nessuno</p>
        {/each}
      </div>
    </section>
  {:else}
    <div class="sidebar-empty-workspace">
      <p>Apri un documento o una cartella Markdown.</p>
      <button onclick={onopenfile}>Apri file</button>
      <button onclick={onopenfolder}>Apri cartella</button>
    </div>
  {/if}
</aside>

<style>
  .sidebar { display: flex; flex-direction: column; height: 100%; overflow: hidden; background: var(--bg-sidebar); }
  .sidebar-header { display: flex; flex-direction: column; gap: .2rem; padding: .75rem; border-bottom: 1px solid var(--border); }
  .workspace-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .workspace-kind { color: var(--fg-muted); font-size: .8rem; }
  .sidebar-search { padding: .5rem; }
  .sidebar-search input { width: 100%; }
  .file-tree { min-height: 8rem; flex: 1 1 auto; overflow: auto; }
  .tree-root, .flat-files { margin: 0; padding: 0; list-style: none; }
  .flat-file, .connection-link { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: .3rem .6rem; border: 0; background: transparent; text-align: left; }
  .flat-file.active { color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .flat-file span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .connections { max-height: 38%; overflow: auto; padding: .65rem; border-top: 1px solid var(--border); }
  .connections h2, .connections h3, .connections p { margin: 0; }
  .connections h2 { margin-bottom: .5rem; font-size: .95rem; }
  .connection-group + .connection-group { margin-top: .7rem; }
  .connection-group h3 { margin-bottom: .25rem; color: var(--fg-muted); font-size: .78rem; }
  .connection-link { padding-left: 0; }
  .connection-link .missing { color: var(--fg-muted); text-decoration: line-through; }
  .link-count { color: var(--fg-muted); font-size: .75rem; }
  .muted, .sidebar-empty { color: var(--fg-muted); font-size: .85rem; }
  .sidebar-empty { padding: .75rem; }
  .sidebar-empty-workspace { display: grid; align-content: center; gap: .5rem; height: 100%; padding: 1rem; text-align: center; }
</style>
