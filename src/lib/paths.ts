/** Minimal path helpers working with both Windows and POSIX separators. */

export function basename(path: string): string {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i >= 0 ? path.slice(i + 1) : path;
}

export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i > 0 ? path.slice(0, i) : path;
}

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:/;

/** True for `http:`, `mailto:`, `data:`… but not for Windows drive letters. */
export function hasScheme(href: string): boolean {
  return SCHEME.test(href);
}

export function isAbsolutePath(path: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(path) || path.startsWith("\\\\") || path.startsWith("/");
}

/**
 * Resolves `rel` against `baseDir`. Paths starting with `/` are resolved
 * against `root` (the workspace root).
 */
export function resolvePath(baseDir: string, rel: string, root: string = baseDir): string {
  if (/^[a-zA-Z]:[\\/]/.test(rel) || rel.startsWith("\\\\")) return rel;
  const sep = baseDir.includes("\\") ? "\\" : "/";
  const base = rel.startsWith("/") ? root : baseDir;

  const prefixMatch = base.match(/^(\\\\|\/)?/);
  const prefix = prefixMatch?.[1] ? (prefixMatch[1] === "\\\\" ? "\\\\" : "/") : "";
  const parts = base.slice(prefix.length).split(/[\\/]/).filter(Boolean);
  // Segments `..` may never remove: the drive (`C:`), the UNC `server\share`, or nothing on POSIX.
  const floor = prefix === "\\\\" ? 2 : /^[a-zA-Z]:$/.test(parts[0] ?? "") ? 1 : 0;

  for (const part of rel.split(/[\\/]/)) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length > floor) parts.pop();
    } else {
      parts.push(part);
    }
  }
  return prefix + parts.join(sep);
}

/** Path of `path` relative to `root`, using `/` as separator. */
export function relativePath(root: string, path: string): string {
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
  const r = norm(root);
  const p = norm(path);
  if (p.toLowerCase().startsWith(r.toLowerCase() + "/")) return p.slice(r.length + 1);
  return p;
}

export function samePath(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const norm = (p: string) => p.replace(/\\/g, "/");
  return norm(a) === norm(b);
}
