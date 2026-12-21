//! Workspace discovery: a whole folder, or a single file plus every Markdown file
//! reachable from it through links.

use std::collections::{BTreeMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use walkdir::WalkDir;

use crate::links::{extract_links, is_markdown, normalize, path_string, Resolver, Target};

/// Upper bound on the number of files collected, to keep huge folders usable.
pub const MAX_FILES: usize = 20_000;
const IGNORED_DIRS: &[&str] = &["node_modules", "target"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceKind {
    Folder,
    File,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Vec<TreeNode>,
}

/// Workspace description sent to the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub kind: WorkspaceKind,
    pub root: String,
    pub name: String,
    pub entry: Option<String>,
    pub files: Vec<String>,
    pub tree: Vec<TreeNode>,
    pub truncated: bool,
}

#[derive(Debug, Clone)]
pub struct Workspace {
    pub kind: WorkspaceKind,
    /// Folder opened, or the parent folder of the entry file (used to resolve `/` links).
    pub root: PathBuf,
    /// Common ancestor of all files (equals `root` for folders); used for display.
    pub display_root: PathBuf,
    pub entry: Option<PathBuf>,
    pub files: Vec<PathBuf>,
    pub file_set: HashSet<PathBuf>,
    pub truncated: bool,
}

impl Workspace {
    pub fn open(path: &Path) -> Result<Self, String> {
        let path = dunce::canonicalize(path).map_err(|e| format!("Impossibile aprire {}: {e}", path.display()))?;
        if path.is_dir() {
            Ok(Self::folder(path))
        } else if is_markdown(&path) {
            Ok(Self::file(path))
        } else {
            Err(format!("{} non è un file Markdown", path.display()))
        }
    }

    /// Re-scans the workspace, keeping the same root / entry.
    pub fn reload(&self) -> Result<Self, String> {
        match (&self.kind, &self.entry) {
            (WorkspaceKind::File, Some(entry)) => Self::open(entry),
            _ => Self::open(&self.root),
        }
    }

    fn folder(root: PathBuf) -> Self {
        let (files, truncated) = scan_folder(&root);
        Self::build(WorkspaceKind::Folder, root.clone(), root, None, files, truncated)
    }

    fn file(entry: PathBuf) -> Self {
        let root = entry.parent().map(Path::to_path_buf).unwrap_or_else(|| entry.clone());
        let (files, truncated) = collect_reachable(&root, &entry);
        let display_root = common_ancestor(&files).unwrap_or_else(|| root.clone());
        Self::build(WorkspaceKind::File, root, display_root, Some(entry), files, truncated)
    }

    fn build(
        kind: WorkspaceKind,
        root: PathBuf,
        display_root: PathBuf,
        entry: Option<PathBuf>,
        mut files: Vec<PathBuf>,
        truncated: bool,
    ) -> Self {
        files.sort_by_key(|p| p.to_string_lossy().to_lowercase());
        let file_set = files.iter().cloned().collect();
        Self { kind, root, display_root, entry, files, file_set, truncated }
    }

    /// Whether the frontend may read / write `path`.
    pub fn allows(&self, path: &Path) -> bool {
        if !is_markdown(path) {
            return false;
        }
        let path = normalize(path);
        self.file_set.contains(&path) || (self.kind == WorkspaceKind::Folder && path.starts_with(&self.root))
    }

    pub fn info(&self) -> WorkspaceInfo {
        let name = match &self.entry {
            Some(e) => e.file_name(),
            None => self.root.file_name(),
        }
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path_string(&self.root));

        WorkspaceInfo {
            kind: self.kind,
            root: path_string(&self.display_root),
            name,
            entry: self.entry.as_deref().map(path_string),
            files: self.files.iter().map(|p| path_string(p)).collect(),
            tree: build_tree(&self.display_root, &self.files),
            truncated: self.truncated,
        }
    }
}

fn is_ignored_dir(name: &str) -> bool {
    name.starts_with('.') || IGNORED_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

pub fn scan_folder(root: &Path) -> (Vec<PathBuf>, bool) {
    let mut files = Vec::new();
    let walker = WalkDir::new(root).follow_links(false).into_iter().filter_entry(|e| {
        e.depth() == 0 || !e.file_type().is_dir() || !is_ignored_dir(&e.file_name().to_string_lossy())
    });
    for entry in walker.flatten() {
        if entry.file_type().is_file() && is_markdown(entry.path()) {
            if files.len() >= MAX_FILES {
                return (files, true);
            }
            files.push(entry.into_path());
        }
    }
    (files, false)
}

/// Breadth-first traversal of the links starting at `entry`.
pub fn collect_reachable(root: &Path, entry: &Path) -> (Vec<PathBuf>, bool) {
    let resolver = Resolver::new(root, &[]);
    let mut seen: HashSet<PathBuf> = HashSet::from([entry.to_path_buf()]);
    let mut order = vec![entry.to_path_buf()];
    let mut queue = VecDeque::from([entry.to_path_buf()]);

    while let Some(file) = queue.pop_front() {
        let Ok(content) = fs::read_to_string(&file) else { continue };
        for link in extract_links(&content) {
            if let Some(Target::Found(target)) = resolver.resolve(&file, &link) {
                if seen.insert(target.clone()) {
                    if order.len() >= MAX_FILES {
                        return (order, true);
                    }
                    order.push(target.clone());
                    queue.push_back(target);
                }
            }
        }
    }
    (order, false)
}

fn common_ancestor(files: &[PathBuf]) -> Option<PathBuf> {
    let mut iter = files.iter();
    let mut acc = iter.next()?.parent()?.to_path_buf();
    for file in iter {
        while !file.starts_with(&acc) {
            acc = acc.parent()?.to_path_buf();
        }
    }
    Some(acc)
}

#[derive(Default)]
struct DirBuilder {
    dirs: BTreeMap<String, (PathBuf, DirBuilder)>,
    files: Vec<(String, PathBuf)>,
}

impl DirBuilder {
    fn into_nodes(self) -> Vec<TreeNode> {
        let mut dirs: Vec<TreeNode> = self
            .dirs
            .into_values()
            .map(|(path, builder)| TreeNode {
                name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
                path: path_string(&path),
                is_dir: true,
                children: builder.into_nodes(),
            })
            .collect();
        dirs.sort_by_key(|d| d.name.to_lowercase());

        let mut files: Vec<TreeNode> = self
            .files
            .into_iter()
            .map(|(name, path)| TreeNode { name, path: path_string(&path), is_dir: false, children: Vec::new() })
            .collect();
        files.sort_by_key(|f| f.name.to_lowercase());

        dirs.extend(files);
        dirs
    }
}

/// Builds the nested sidebar tree for `files` relative to `root`.
pub fn build_tree(root: &Path, files: &[PathBuf]) -> Vec<TreeNode> {
    let mut top = DirBuilder::default();
    for file in files {
        let Ok(rel) = file.strip_prefix(root) else {
            top.files.push((path_string(file), file.clone()));
            continue;
        };
        let comps: Vec<_> = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
        let Some((name, dirs)) = comps.split_last() else { continue };
        let mut node = &mut top;
        let mut current = root.to_path_buf();
        for dir in dirs {
            current.push(dir);
            node = &mut node.dirs.entry(dir.to_lowercase()).or_insert_with(|| (current.clone(), DirBuilder::default())).1;
        }
        node.files.push((name.clone(), file.clone()));
    }
    top.into_nodes()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = dunce::canonicalize(dir.path()).unwrap();
        (dir, root)
    }

    #[test]
    fn folder_scan_skips_hidden_and_non_markdown() {
        let (_t, root) = tmp();
        fs::create_dir_all(root.join("b/c")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::write(root.join("a.md"), "").unwrap();
        fs::write(root.join("b/c/d.markdown"), "").unwrap();
        fs::write(root.join("b/notes.txt"), "").unwrap();
        fs::write(root.join(".git/x.md"), "").unwrap();
        fs::write(root.join("node_modules/pkg/readme.md"), "").unwrap();

        let ws = Workspace::open(&root).unwrap();
        assert_eq!(ws.kind, WorkspaceKind::Folder);
        assert_eq!(ws.files, vec![root.join("a.md"), root.join("b").join("c").join("d.markdown")]);

        let info = ws.info();
        assert_eq!(info.tree.len(), 2);
        assert_eq!(info.tree[0].name, "b", "directories come first");
        assert_eq!(info.tree[0].children[0].name, "c");
        assert_eq!(info.tree[0].children[0].children[0].name, "d.markdown");
        assert_eq!(info.tree[1].name, "a.md");

        assert!(ws.allows(&root.join("b").join("new.md")));
        assert!(!ws.allows(&root.join("b").join("notes.txt")));
        assert!(!ws.allows(&root.parent().unwrap().join("other.md")));
    }

    #[test]
    fn single_file_collects_linked_files_transitively() {
        let (_t, root) = tmp();
        let docs = root.join("docs");
        fs::create_dir_all(&docs).unwrap();
        fs::write(docs.join("start.md"), "[n](next.md) [u](../up.md) [m](missing.md)").unwrap();
        fs::write(docs.join("next.md"), "[[start]] [back](start.md)").unwrap();
        fs::write(root.join("up.md"), "[deep](docs/deeper.md)").unwrap();
        fs::write(docs.join("deeper.md"), "no links").unwrap();
        fs::write(docs.join("unrelated.md"), "").unwrap();

        let ws = Workspace::open(&docs.join("start.md")).unwrap();
        assert_eq!(ws.kind, WorkspaceKind::File);
        assert_eq!(ws.files.len(), 4);
        assert!(!ws.file_set.contains(&docs.join("unrelated.md")));
        assert_eq!(ws.display_root, root);
        assert!(ws.allows(&root.join("up.md")));
        assert!(!ws.allows(&docs.join("unrelated.md")));

        let info = ws.info();
        assert_eq!(info.name, "start.md");
        assert_eq!(info.entry.as_deref(), Some(path_string(&docs.join("start.md")).as_str()));
    }

    #[test]
    fn rejects_non_markdown_files() {
        let (_t, root) = tmp();
        fs::write(root.join("a.txt"), "").unwrap();
        assert!(Workspace::open(&root.join("a.txt")).is_err());
        assert!(Workspace::open(&root.join("nope.md")).is_err());
    }

    #[test]
    fn allows_rejects_parent_segments_that_escape_the_folder() {
        let (_t, root) = tmp();
        let docs = root.join("docs");
        fs::create_dir_all(&docs).unwrap();
        fs::write(docs.join("a.md"), "").unwrap();
        let ws = Workspace::open(&docs).unwrap();

        assert!(ws.allows(&docs.join("nested").join("ok.md")));
        assert!(!ws.allows(&docs.join("..").join("outside.md")));
    }

    #[test]
    fn folder_named_with_dot_prefix_is_still_scanned() {
        let (_t, root) = tmp();
        let notes = root.join(".notes");
        fs::create_dir_all(&notes).unwrap();
        fs::write(notes.join("a.md"), "").unwrap();

        let ws = Workspace::open(&notes).unwrap();
        assert_eq!(ws.files, vec![notes.join("a.md")]);
    }

    #[test]
    fn build_tree_merges_case_variants_and_sorts_dirs_first() {
        let root = PathBuf::from("root");
        let files = vec![
            root.join("Zeta.md"),
            root.join("alpha.md"),
            root.join("Docs").join("b.md"),
            root.join("docs").join("A.md"),
            root.join("beta").join("x").join("y.md"),
            root.join("beta").join("z.md"),
        ];
        let tree = build_tree(&root, &files);

        let names: Vec<&str> = tree.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, ["beta", "Docs", "alpha.md", "Zeta.md"]);
        let docs: Vec<&str> = tree[1].children.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(docs, ["A.md", "b.md"]);
        let beta: Vec<&str> = tree[0].children.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(beta, ["x", "z.md"], "nested directory comes before files");
    }

    #[test]
    fn single_file_ignores_non_markdown_links_and_follows_directory_index() {
        let (_t, root) = tmp();
        let docs = root.join("docs");
        fs::create_dir_all(docs.join("guide")).unwrap();
        fs::write(docs.join("start.md"), "[img](pic.png) [txt](notes.txt) [dir](guide/) [gone](none.md)").unwrap();
        fs::write(docs.join("guide").join("README.md"), "").unwrap();
        fs::write(docs.join("pic.png"), "").unwrap();
        fs::write(docs.join("notes.txt"), "").unwrap();

        let ws = Workspace::open(&docs.join("start.md")).unwrap();
        assert_eq!(ws.files, vec![docs.join("guide").join("README.md"), docs.join("start.md")]);
    }
}
