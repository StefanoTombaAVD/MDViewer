import { isAbsolutePath } from "./paths";

export const FOLDER_ID_PREFIX = "dir:";

export interface FolderGroup {
  /** Compound node id, e.g. `dir:docs/api`. */
  id: string;
  /** Folder name shown on the box, e.g. `api`. */
  label: string;
  /** Workspace-relative folder path, e.g. `docs/api`. */
  path: string;
  /** Id of the enclosing folder box, if any. */
  parent?: string;
}

export interface FolderGrouping {
  folders: FolderGroup[];
  /** Node id → id of the folder box that directly contains it. */
  parentOf: Map<string, string>;
}

/** `docs/api/x.md` → `["docs", "docs/api"]`; root files and absolute (outside) paths have no folders. */
export function folderChain(rel: string): string[] {
  if (!rel || isAbsolutePath(rel)) return [];
  const parts = rel.split("/").filter(Boolean);
  const chain: string[] = [];
  for (let i = 1; i < parts.length; i += 1) chain.push(parts.slice(0, i).join("/"));
  return chain;
}

/** Builds nested folder boxes for the given graph nodes (nodes outside the workspace are left ungrouped). */
export function groupByFolder(nodes: { id: string; rel: string; kind: string }[]): FolderGrouping {
  const folders = new Map<string, FolderGroup>();
  const parentOf = new Map<string, string>();
  for (const node of nodes) {
    if (node.kind === "outside") continue;
    const chain = folderChain(node.rel);
    if (chain.length === 0) continue;
    chain.forEach((path, index) => {
      const id = FOLDER_ID_PREFIX + path;
      if (folders.has(id)) return;
      folders.set(id, {
        id,
        path,
        label: path.slice(path.lastIndexOf("/") + 1),
        parent: index > 0 ? FOLDER_ID_PREFIX + chain[index - 1] : undefined,
      });
    });
    parentOf.set(node.id, FOLDER_ID_PREFIX + chain[chain.length - 1]);
  }
  return { folders: [...folders.values()], parentOf };
}
