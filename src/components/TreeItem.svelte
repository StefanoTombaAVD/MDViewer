<script lang="ts">
  import type { TreeNode } from "../lib/api";
  import { samePath } from "../lib/paths";
  import Icon from "./Icon.svelte";
  import TreeItem from "./TreeItem.svelte";

  interface Props {
    node: TreeNode;
    depth?: number;
    currentPath: string | null;
    expanded: Record<string, boolean>;
    onopen: (path: string) => void;
    ontoggle: (path: string, currentlyOpen: boolean) => void;
    dirtyPath: string | null;
  }
  let { node, depth = 0, currentPath, expanded, onopen, ontoggle, dirtyPath }: Props = $props();
  let isOpen = $derived(expanded[node.path] ?? depth === 0);
  let active = $derived(!node.isDir && samePath(node.path, currentPath));
</script>

<li class={["tree-node", node.isDir && "tree-directory"]} style:--depth={depth}>
  {#if node.isDir}
    <button class="tree-row directory-row" aria-expanded={isOpen} onclick={() => ontoggle(node.path, isOpen)} title={node.path}>
      <span class={["tree-chevron", isOpen && "expanded"]}><Icon name="chevron-right" size={12} strokeWidth={2.2} /></span>
      <Icon name={isOpen ? "folder-open" : "folder"} size={15} class="tree-icon folder-icon" />
      <span class="tree-name">{node.name}</span>
    </button>
    {#if isOpen}
      <ul class="tree-children">
        {#each node.children as child (child.path)}
          <TreeItem node={child} depth={depth + 1} {currentPath} {expanded} {onopen} {ontoggle} {dirtyPath} />
        {/each}
      </ul>
    {/if}
  {:else}
    <button
      class={["tree-row", "file-row", active && "active"]}
      aria-current={active ? "page" : undefined}
      onclick={() => onopen(node.path)}
      title={node.path}
    >
      <span class="tree-chevron spacer" aria-hidden="true"></span>
      <Icon name="markdown" size={15} class="tree-icon file-icon" />
      <span class="tree-name">{node.name}</span>
      {#if samePath(node.path, dirtyPath)}<span class="dirty-marker" title="Modifiche non salvate"></span>{/if}
    </button>
  {/if}
</li>

<style>
  .tree-node, .tree-children { margin: 0; padding: 0; list-style: none; }
  .tree-node { --indent: 14px; }
  .tree-children { position: relative; }
  .tree-children::before {
    content: "";
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: calc(var(--depth) * var(--indent) + 13px);
    width: 1px;
    background: var(--border);
    pointer-events: none;
  }
  .tree-directory:hover > .tree-children::before { background: var(--border-strong); }

  .tree-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 28px;
    padding: 0 8px 0 calc(var(--depth) * var(--indent) + 6px);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    font-size: var(--text-base);
    text-align: left;
    transition: background-color var(--duration) var(--ease), color var(--duration) var(--ease);
  }
  .tree-row:hover { background: var(--bg-hover); }
  .tree-row:focus-visible { outline-offset: -2px; }
  .tree-row.active { background: var(--accent-soft); color: var(--accent-text); font-weight: 550; }
  .tree-row.active::before {
    content: "";
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--accent);
  }

  .tree-chevron {
    display: grid;
    place-items: center;
    flex: 0 0 14px;
    height: 14px;
    color: var(--fg-subtle);
    transition: transform var(--duration) var(--ease);
  }
  .tree-chevron.expanded { transform: rotate(90deg); }
  .directory-row:hover .tree-chevron { color: var(--fg); }
  .tree-row :global(.folder-icon) { color: var(--fg-muted); }
  .tree-row :global(.file-icon) { color: var(--fg-subtle); }
  .tree-row.active :global(.file-icon) { color: var(--accent); }
  .directory-row .tree-name { font-weight: 500; }
  .tree-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dirty-marker {
    flex: 0 0 7px;
    height: 7px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--warning);
  }
</style>
