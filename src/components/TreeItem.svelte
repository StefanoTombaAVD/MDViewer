<script lang="ts">
  import type { TreeNode } from "../lib/api";
  import { samePath } from "../lib/paths";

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
</script>

<li class="tree-node" class:tree-directory={node.isDir}>
  {#if node.isDir}
    <button class="tree-row directory-row" style:padding-left={`${depth * .9 + .35}rem`} onclick={() => ontoggle(node.path, isOpen)}>
      <span class="tree-chevron" class:expanded={isOpen}>{isOpen ? "▾" : "▸"}</span>
      <span class="tree-name">{node.name}</span>
    </button>
    {#if isOpen}
      <ul class="tree-children">
        {#each node.children as child (child.path)}
          <svelte:self node={child} depth={depth + 1} {currentPath} {expanded} {onopen} {ontoggle} {dirtyPath} />
        {/each}
      </ul>
    {/if}
  {:else}
    <button
      class="tree-row file-row"
      class:active={samePath(node.path, currentPath)}
      style:padding-left={`${depth * .9 + 1.35}rem`}
      onclick={() => onopen(node.path)}
      title={node.path}
    >
      <span class="tree-name">{node.name}</span>
      {#if samePath(node.path, dirtyPath)}<span class="dirty-marker" title="Modifiche non salvate">●</span>{/if}
    </button>
  {/if}
</li>

<style>
  .tree-node, .tree-children { margin: 0; padding: 0; list-style: none; }
  .tree-row { display: flex; align-items: center; gap: .3rem; width: 100%; min-height: 1.8rem; padding-right: .5rem; border: 0; background: transparent; text-align: left; }
  .tree-row.active { background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent); }
  .tree-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dirty-marker { margin-left: auto; color: var(--accent); font-size: .7em; }
</style>
