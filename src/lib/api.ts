import { invoke } from "@tauri-apps/api/core";

export type WorkspaceKind = "folder" | "file";

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

export interface WorkspaceInfo {
  kind: WorkspaceKind;
  root: string;
  name: string;
  entry: string | null;
  files: string[];
  tree: TreeNode[];
  truncated: boolean;
}

export type NodeKind = "file" | "outside" | "missing";

export interface GraphNode {
  id: string;
  label: string;
  rel: string;
  kind: NodeKind;
}

export interface GraphEdge {
  source: string;
  target: string;
  count: number;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type ResolvedLink =
  | { status: "found"; path: string }
  | { status: "missing"; path: string }
  | { status: "other" };

export const api = {
  takePendingPath: () => invoke<string | null>("take_pending_path"),
  openWorkspace: (path: string) => invoke<WorkspaceInfo>("open_workspace", { path }),
  refreshWorkspace: () => invoke<WorkspaceInfo>("refresh_workspace"),
  readFile: (path: string) => invoke<string>("read_file", { path }),
  writeFile: (path: string, content: string) => invoke<void>("write_file", { path, content }),
  linkGraph: () => invoke<Graph>("link_graph"),
  resolveLink: (from: string, href: string, wiki: boolean) =>
    invoke<ResolvedLink>("resolve_link", { from, href, wiki }),
};

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
