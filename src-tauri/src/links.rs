//! Extraction and resolution of links between Markdown files, and construction
//! of the link graph shown in the "Relations" view.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};

use percent_encoding::percent_decode_str;
use pulldown_cmark::{Event, LinkType, Options, Parser, Tag};
use serde::Serialize;

pub const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd", "mkdn", "mdwn"];

pub fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| MARKDOWN_EXTENSIONS.iter().any(|m| m.eq_ignore_ascii_case(e)))
        .unwrap_or(false)
}

/// A link found in a Markdown document, before resolution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RawLink {
    /// Standard `[text](href)` / reference / autolink.
    Standard(String),
    /// Wiki-style `[[Target]]` or `[[Target|alias]]`.
    Wiki(String),
}

pub fn extract_links(markdown: &str) -> Vec<RawLink> {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_FOOTNOTES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TASKLISTS);
    opts.insert(Options::ENABLE_WIKILINKS);

    Parser::new_ext(markdown, opts)
        .filter_map(|event| match event {
            Event::Start(Tag::Link { link_type, dest_url, .. }) => match link_type {
                LinkType::WikiLink { .. } => Some(RawLink::Wiki(dest_url.to_string())),
                LinkType::Email => None,
                _ => Some(RawLink::Standard(dest_url.to_string())),
            },
            _ => None,
        })
        .collect()
}

/// Result of resolving a link against the file system.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    /// Existing Markdown file (canonical path).
    Found(PathBuf),
    /// Markdown file referenced by the link that does not exist.
    Missing(PathBuf),
}

/// Lexically normalises a path (resolves `.` and `..` without touching the disk).
pub fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn has_url_scheme(href: &str) -> bool {
    let Some(idx) = href.find(':') else { return false };
    let scheme = &href[..idx];
    // A single letter is a Windows drive (`C:\...`), not a URL scheme.
    scheme.len() > 1
        && scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && scheme.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

fn canonical(path: &Path) -> PathBuf {
    dunce::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

fn with_md_extension(path: &Path) -> PathBuf {
    let mut s = path.as_os_str().to_owned();
    s.push(".md");
    PathBuf::from(s)
}

/// Resolves links relative to a workspace.
pub struct Resolver {
    root: PathBuf,
    by_rel: HashMap<String, PathBuf>,
    by_stem: HashMap<String, Vec<PathBuf>>,
}

impl Resolver {
    pub fn new(root: &Path, files: &[PathBuf]) -> Self {
        let mut by_rel = HashMap::new();
        let mut by_stem: HashMap<String, Vec<PathBuf>> = HashMap::new();
        for file in files {
            if let Ok(rel) = file.strip_prefix(root) {
                let rel = rel.with_extension("");
                by_rel.insert(path_key(&rel), file.clone());
            }
            if let Some(stem) = file.file_stem().and_then(|s| s.to_str()) {
                by_stem.entry(stem.to_lowercase()).or_default().push(file.clone());
            }
        }
        Self { root: root.to_path_buf(), by_rel, by_stem }
    }

    pub fn resolve(&self, from: &Path, link: &RawLink) -> Option<Target> {
        match link {
            RawLink::Standard(href) => self.resolve_standard(from, href),
            RawLink::Wiki(target) => self.resolve_wiki(from, target),
        }
    }

    fn base_dir<'a>(&'a self, from: &'a Path) -> &'a Path {
        from.parent().unwrap_or(&self.root)
    }

    fn resolve_standard(&self, from: &Path, href: &str) -> Option<Target> {
        let href = href.trim();
        if href.is_empty() || href.starts_with('#') || has_url_scheme(href) {
            return None;
        }
        let href = href.split('#').next().unwrap_or_default();
        let href = href.split('?').next().unwrap_or_default();
        if href.is_empty() {
            return None;
        }
        let decoded = percent_decode_str(href).decode_utf8_lossy().replace('\\', "/");

        let candidate = if let Some(stripped) = decoded.strip_prefix('/') {
            self.root.join(stripped)
        } else {
            self.base_dir(from).join(&decoded)
        };
        let candidate = normalize(&candidate);

        if is_markdown(&candidate) {
            return Some(if candidate.is_file() {
                Target::Found(canonical(&candidate))
            } else {
                Target::Missing(candidate)
            });
        }
        if candidate.is_dir() {
            return ["README.md", "readme.md", "index.md"]
                .iter()
                .map(|n| candidate.join(n))
                .find(|p| p.is_file())
                .map(|p| Target::Found(canonical(&p)));
        }
        if candidate.extension().is_none() {
            let with_ext = with_md_extension(&candidate);
            if with_ext.is_file() {
                return Some(Target::Found(canonical(&with_ext)));
            }
        }
        None
    }

    fn resolve_wiki(&self, from: &Path, target: &str) -> Option<Target> {
        let target = target.split('#').next().unwrap_or_default().trim().replace('\\', "/");
        if target.is_empty() {
            return None;
        }
        let target_path = Path::new(&target);
        let no_ext = if is_markdown(target_path) { target_path.with_extension("") } else { target_path.to_path_buf() };

        if let Some(found) = self.by_rel.get(&path_key(&no_ext)) {
            return Some(Target::Found(found.clone()));
        }

        let relative = normalize(&self.base_dir(from).join(&no_ext));
        let relative = with_md_extension(&relative);
        if relative.is_file() {
            return Some(Target::Found(canonical(&relative)));
        }

        let stem = no_ext.file_name().and_then(|s| s.to_str()).unwrap_or_default().to_lowercase();
        if let Some(candidates) = self.by_stem.get(&stem) {
            // Prefer a file in the same directory, then the shortest path.
            let dir = self.base_dir(from);
            let best = candidates
                .iter()
                .find(|c| c.parent() == Some(dir))
                .or_else(|| candidates.iter().min_by_key(|c| c.components().count()));
            if let Some(best) = best {
                return Some(Target::Found(best.clone()));
            }
        }
        Some(Target::Missing(relative))
    }
}

fn path_key(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").to_lowercase()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum NodeKind {
    /// File belonging to the workspace.
    File,
    /// Existing Markdown file outside the workspace.
    Outside,
    /// Linked Markdown file that does not exist.
    Missing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    pub id: String,
    pub label: String,
    pub rel: String,
    pub kind: NodeKind,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub count: u32,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Graph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

pub fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Path relative to `root` with forward slashes, or the full path when outside it.
pub fn relative_display(root: &Path, path: &Path) -> String {
    match path.strip_prefix(root) {
        Ok(rel) => rel.to_string_lossy().replace('\\', "/"),
        Err(_) => path.to_string_lossy().into_owned(),
    }
}

/// Builds the link graph of `files`, reading each file with `read`. Links are
/// resolved against `root`; node paths are displayed relative to `display_root`.
pub fn build_graph<F>(root: &Path, display_root: &Path, files: &[PathBuf], read: F) -> Graph
where
    F: Fn(&Path) -> Option<String>,
{
    let resolver = Resolver::new(root, files);
    let in_workspace: HashSet<&PathBuf> = files.iter().collect();
    let mut extra: BTreeMap<PathBuf, NodeKind> = BTreeMap::new();
    let mut edges: BTreeMap<(PathBuf, PathBuf), u32> = BTreeMap::new();

    for file in files {
        let Some(content) = read(file) else { continue };
        for link in extract_links(&content) {
            let target = match resolver.resolve(file, &link) {
                Some(Target::Found(p)) => {
                    if !in_workspace.contains(&p) {
                        extra.entry(p.clone()).or_insert(NodeKind::Outside);
                    }
                    p
                }
                Some(Target::Missing(p)) => {
                    extra.entry(p.clone()).or_insert(NodeKind::Missing);
                    p
                }
                None => continue,
            };
            if &target == file {
                continue;
            }
            *edges.entry((file.clone(), target)).or_insert(0) += 1;
        }
    }

    let node = |path: &Path, kind: NodeKind| GraphNode {
        id: path_string(path),
        label: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        rel: relative_display(display_root, path),
        kind,
    };

    let mut nodes: Vec<GraphNode> = files.iter().map(|f| node(f, NodeKind::File)).collect();
    nodes.extend(extra.iter().map(|(p, k)| node(p, *k)));

    let edges = edges
        .into_iter()
        .map(|((s, t), count)| GraphEdge { source: path_string(&s), target: path_string(&t), count })
        .collect();

    Graph { nodes, edges }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn setup() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = dunce::canonicalize(dir.path()).unwrap();
        fs::create_dir_all(root.join("docs/sub")).unwrap();
        fs::write(root.join("index.md"), "# Index").unwrap();
        fs::write(root.join("docs/guide.md"), "# Guide").unwrap();
        fs::write(root.join("docs/sub/deep.md"), "# Deep").unwrap();
        fs::write(root.join("docs/README.md"), "# Docs").unwrap();
        fs::write(root.join("docs/image.png"), "").unwrap();
        (dir, root)
    }

    fn all_files(root: &Path) -> Vec<PathBuf> {
        vec![
            root.join("index.md"),
            root.join("docs").join("guide.md"),
            root.join("docs").join("sub").join("deep.md"),
            root.join("docs").join("README.md"),
        ]
    }

    #[test]
    fn extracts_standard_and_wiki_links_but_not_code() {
        let md = "See [a](a.md), <https://x.io>, [[Wiki Page|alias]] and ![img](i.png).\n\n```\n[b](b.md)\n```\n\n[c][ref]\n\n[ref]: c.md\n";
        let links = extract_links(md);
        assert_eq!(
            links,
            vec![
                RawLink::Standard("a.md".into()),
                RawLink::Standard("https://x.io".into()),
                RawLink::Wiki("Wiki Page".into()),
                RawLink::Standard("c.md".into()),
            ]
        );
    }

    #[test]
    fn resolves_relative_absolute_and_encoded_links() {
        let (_tmp, root) = setup();
        let files = all_files(&root);
        let r = Resolver::new(&root, &files);
        let docs = root.join("docs");
        let from = docs.join("guide.md");
        let deep = docs.join("sub").join("deep.md");

        let found = |href: &str| r.resolve(&from, &RawLink::Standard(href.into()));
        assert_eq!(found("sub/deep.md#section"), Some(Target::Found(deep.clone())));
        assert_eq!(found("../index.md"), Some(Target::Found(root.join("index.md"))));
        assert_eq!(found("/index.md"), Some(Target::Found(root.join("index.md"))));
        assert_eq!(found("./sub/deep"), Some(Target::Found(deep.clone())));
        assert_eq!(found("sub%2Fdeep.md"), Some(Target::Found(deep.clone())));
        assert_eq!(found("."), Some(Target::Found(docs.join("README.md"))));
        assert_eq!(found("missing.md"), Some(Target::Missing(docs.join("missing.md"))));
        assert_eq!(found("image.png"), None);
        assert_eq!(found("https://example.com/a.md"), None);
        assert_eq!(found("mailto:a@b.c"), None);
        assert_eq!(found("#heading"), None);
    }

    #[test]
    fn resolves_wiki_links_by_path_and_name() {
        let (_tmp, root) = setup();
        let files = all_files(&root);
        let r = Resolver::new(&root, &files);
        let from = root.join("index.md");
        let docs = root.join("docs");

        let wiki = |t: &str| r.resolve(&from, &RawLink::Wiki(t.into()));
        assert_eq!(wiki("Deep"), Some(Target::Found(docs.join("sub").join("deep.md"))));
        assert_eq!(wiki("docs/guide"), Some(Target::Found(docs.join("guide.md"))));
        assert_eq!(wiki("guide#intro"), Some(Target::Found(docs.join("guide.md"))));
        assert_eq!(wiki("Nope"), Some(Target::Missing(root.join("Nope.md"))));
    }

    #[test]
    fn builds_graph_with_counts_missing_and_outside_nodes() {
        let (_tmp, root) = setup();
        let ws = root.join("docs");
        fs::write(
            ws.join("guide.md"),
            "[d](sub/deep.md) [d2](sub/deep.md) [x](nope.md) [up](../index.md) [self](guide.md)",
        )
        .unwrap();
        let files = vec![ws.join("guide.md"), ws.join("sub").join("deep.md")];

        let graph = build_graph(&ws, &ws, &files, |p| fs::read_to_string(p).ok());

        let kinds: HashMap<&str, NodeKind> = graph.nodes.iter().map(|n| (n.rel.as_str(), n.kind)).collect();
        assert_eq!(kinds["guide.md"], NodeKind::File);
        assert_eq!(kinds["nope.md"], NodeKind::Missing);
        assert_eq!(kinds[path_string(&root.join("index.md")).as_str()], NodeKind::Outside);

        let deep = path_string(&ws.join("sub").join("deep.md"));
        let edge = graph.edges.iter().find(|e| e.target == deep).unwrap();
        assert_eq!(edge.count, 2);
        assert_eq!(graph.edges.len(), 3, "self links are ignored");
    }

    #[test]
    fn url_scheme_detection_ignores_drive_letters() {
        assert!(has_url_scheme("http://x"));
        assert!(has_url_scheme("vscode-file:x"));
        assert!(!has_url_scheme("C:/docs/a.md"));
        assert!(!has_url_scheme("docs/a.md"));
    }

    #[test]
    fn ignores_links_in_inline_code_images_and_email_autolinks() {
        let md = "Use `[a](a.md)` or `[[Wiki]]`, not <me@example.com>. ![pic](pic.md) and [b](b.md)";
        let links: Vec<RawLink> = extract_links(md);
        assert_eq!(links, vec![RawLink::Standard("b.md".into())]);
    }

    #[test]
    fn markdown_extensions_are_matched_case_insensitively() {
        assert!(is_markdown(Path::new("NOTES.MD")));
        assert!(is_markdown(Path::new("a/b.Markdown")));
        assert!(is_markdown(Path::new("c.mkdn")));
        assert!(!is_markdown(Path::new("d.txt")));
        assert!(!is_markdown(Path::new("README")));
        assert!(!is_markdown(Path::new("archive.md.zip")));
    }

    #[test]
    fn resolves_angle_bracket_and_encoded_spaces_and_uppercase_names() {
        let (_tmp, root) = setup();
        let docs = root.join("docs");
        fs::write(docs.join("my file.md"), "").unwrap();
        fs::write(docs.join("NOTES.MD"), "").unwrap();
        let mut files = all_files(&root);
        files.extend([docs.join("my file.md"), docs.join("NOTES.MD")]);
        let r = Resolver::new(&root, &files);
        let from = docs.join("guide.md");

        assert_eq!(
            extract_links("[x](<my file.md>)"),
            vec![RawLink::Standard("my file.md".into())]
        );
        let found = |href: &str| r.resolve(&from, &RawLink::Standard(href.into()));
        assert_eq!(found("my%20file.md"), Some(Target::Found(docs.join("my file.md"))));
        assert_eq!(found("my file.md"), Some(Target::Found(docs.join("my file.md"))));
        assert_eq!(found("NOTES.MD?v=2#top"), Some(Target::Found(docs.join("NOTES.MD"))));
    }

    #[test]
    fn wiki_links_accept_explicit_extension_and_folder_qualifiers() {
        let (_tmp, root) = setup();
        let files = all_files(&root);
        let r = Resolver::new(&root, &files);
        let from = root.join("docs").join("sub").join("deep.md");

        let wiki = |t: &str| r.resolve(&from, &RawLink::Wiki(t.into()));
        assert_eq!(wiki("guide.md"), Some(Target::Found(root.join("docs").join("guide.md"))));
        assert_eq!(wiki("docs/guide.md#top"), Some(Target::Found(root.join("docs").join("guide.md"))));
    }

    #[test]
    fn wiki_stem_fallback_picks_the_shallowest_match() {
        let (_tmp, root) = setup();
        fs::create_dir_all(root.join("deep")).unwrap();
        fs::write(root.join("deep").join("notes.md"), "").unwrap();
        fs::write(root.join("docs").join("sub").join("notes.md"), "").unwrap();
        let files = vec![root.join("deep").join("notes.md"), root.join("docs").join("sub").join("notes.md")];
        let r = Resolver::new(&root, &files);

        let found = r.resolve(&root.join("index.md"), &RawLink::Wiki("notes".into()));
        assert_eq!(found, Some(Target::Found(root.join("deep").join("notes.md"))));
    }

    #[test]
    fn directory_links_resolve_only_to_index_files() {
        let (_tmp, root) = setup();
        fs::create_dir_all(root.join("empty")).unwrap();
        let files = all_files(&root);
        let r = Resolver::new(&root, &files);
        let from = root.join("index.md");

        let found = |href: &str| r.resolve(&from, &RawLink::Standard(href.into()));
        assert_eq!(found("docs"), Some(Target::Found(root.join("docs").join("README.md"))));
        assert_eq!(found("docs/sub"), None, "directory without an index file");
        assert_eq!(found("empty"), None);
        assert_eq!(found("no-extension"), None);
    }

    #[test]
    fn normalize_resolves_dot_segments_lexically() {
        assert_eq!(normalize(Path::new("a/./b/../c.md")), PathBuf::from("a/c.md"));
        assert_eq!(normalize(Path::new("../x/../y.md")), PathBuf::from("../y.md"));
    }
}
