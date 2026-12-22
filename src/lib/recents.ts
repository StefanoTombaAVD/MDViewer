import type { WorkspaceKind } from "./api";
import { samePath } from "./paths";

export interface RecentItem {
  path: string;
  kind: WorkspaceKind;
  name: string;
}

export const MAX_RECENTS = 10;
const STORAGE_KEY = "mdviewer.recents";

export function removeRecent(items: RecentItem[], path: string): RecentItem[] {
  return items.filter((item) => !samePath(item.path, path));
}

/** Puts `item` first, dropping any previous entry for the same path. */
export function addRecent(items: RecentItem[], item: RecentItem): RecentItem[] {
  return [item, ...removeRecent(items, item.path)].slice(0, MAX_RECENTS);
}

function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== "object" || value === null) return false;
  const { path, kind, name } = value as Record<string, unknown>;
  return typeof path === "string" && path !== "" && typeof name === "string" && (kind === "file" || kind === "folder");
}

/** Parses stored data, ignoring anything that is not a valid entry. */
export function parseRecents(raw: string | null): RecentItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isRecentItem).slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export function loadRecents(): RecentItem[] {
  return parseRecents(localStorage.getItem(STORAGE_KEY));
}

export function saveRecents(items: RecentItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}
