mod links;
mod workspace;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, DebouncedEventBatch, Debouncer};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use links::{is_markdown, path_string, Graph, RawLink, Resolver, Target};
use workspace::{Workspace, WorkspaceInfo, WorkspaceKind};

#[derive(Default)]
struct AppState {
    workspace: Mutex<Option<Workspace>>,
    watcher: Mutex<Option<Debouncer<RecommendedWatcher>>>,
    /// File or folder the system asked to open, until the frontend takes it.
    pending_path: Mutex<Option<PathBuf>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn current_workspace(state: &AppState) -> Result<Workspace, String> {
    lock(&state.workspace).clone().ok_or_else(|| "Nessun file o cartella aperto".to_string())
}

/// Canonicalises `path` and checks that it belongs to the open workspace.
fn checked_path(state: &AppState, path: &str) -> Result<PathBuf, String> {
    let canonical = dunce::canonicalize(path).map_err(|e| format!("{path}: {e}"))?;
    let allowed = lock(&state.workspace).as_ref().is_some_and(|ws| ws.allows(&canonical));
    if allowed {
        Ok(canonical)
    } else {
        Err(format!("Accesso negato: {path}"))
    }
}

/// Emits `workspace-changed` with the Markdown files / folders touched on disk.
fn start_watcher(app: &AppHandle, ws: &Workspace) -> Option<Debouncer<RecommendedWatcher>> {
    let handle = app.clone();
    let mut debouncer = new_debouncer(Duration::from_millis(400), move |res: DebounceEventResult| {
        let Ok(batch) = res else { return };
        if matches!(batch, DebouncedEventBatch::Rescan) {
            let _ = handle.emit("workspace-changed", Vec::<String>::new());
            return;
        }
        let DebouncedEventBatch::Events(events) = batch else { return };
        let paths: Vec<String> = events
            .into_iter()
            .map(|e| e.path)
            .filter(|p| is_markdown(p) || p.extension().is_none())
            .filter(|p| !p.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')))
            .map(|p| path_string(&p))
            .collect();
        if !paths.is_empty() {
            let _ = handle.emit("workspace-changed", paths);
        }
    })
    .ok()?;

    match ws.kind {
        WorkspaceKind::Folder => {
            debouncer.watcher().watch(&ws.root, RecursiveMode::Recursive).ok()?;
        }
        WorkspaceKind::File => {
            // Watch parent folders: editors often save by replacing the file.
            let mut dirs: Vec<&Path> = ws.files.iter().filter_map(|f| f.parent()).collect();
            dirs.sort();
            dirs.dedup();
            for dir in dirs {
                let _ = debouncer.watcher().watch(dir, RecursiveMode::NonRecursive);
            }
        }
    }
    Some(debouncer)
}

fn activate(app: &AppHandle, state: &AppState, ws: Workspace, restart_watcher: bool) -> WorkspaceInfo {
    let _ = app.asset_protocol_scope().allow_directory(&ws.display_root, true);
    if restart_watcher {
        let mut watcher = lock(&state.watcher);
        *watcher = None;
        *watcher = start_watcher(app, &ws);
    }
    let info = ws.info();
    *lock(&state.workspace) = Some(ws);
    info
}

#[tauri::command]
fn take_pending_path(state: State<'_, AppState>) -> Option<String> {
    lock(&state.pending_path).take().map(|p| path_string(&p))
}

#[tauri::command]
async fn open_workspace(app: AppHandle, state: State<'_, AppState>, path: String) -> Result<WorkspaceInfo, String> {
    let ws = tauri::async_runtime::spawn_blocking(move || Workspace::open(Path::new(&path)))
        .await
        .map_err(|e| e.to_string())??;
    Ok(activate(&app, &state, ws, true))
}

#[tauri::command]
async fn refresh_workspace(app: AppHandle, state: State<'_, AppState>) -> Result<WorkspaceInfo, String> {
    let current = current_workspace(&state)?;
    let ws = tauri::async_runtime::spawn_blocking(move || current.reload().map(|ws| (current, ws)))
        .await
        .map_err(|e| e.to_string())??;
    let (old, ws) = ws;
    // Folders are watched recursively; single-file workspaces watch the folders of their files.
    let restart = ws.kind == WorkspaceKind::File && ws.files != old.files;
    Ok(activate(&app, &state, ws, restart))
}

#[tauri::command]
fn read_file(state: State<'_, AppState>, path: String) -> Result<String, String> {
    let path = checked_path(&state, &path)?;
    fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))
}

#[tauri::command]
fn write_file(state: State<'_, AppState>, path: String, content: String) -> Result<(), String> {
    let path = checked_path(&state, &path)?;
    fs::write(&path, content).map_err(|e| format!("{}: {e}", path.display()))
}

#[tauri::command]
async fn link_graph(state: State<'_, AppState>) -> Result<Graph, String> {
    let ws = current_workspace(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        links::build_graph(&ws.root, &ws.display_root, &ws.files, |p| fs::read_to_string(p).ok())
    })
    .await
    .map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase", tag = "status", content = "path")]
enum ResolvedLink {
    /// Existing Markdown file.
    Found(String),
    /// Markdown file that does not exist.
    Missing(String),
    /// Not a link to a Markdown file.
    Other,
}

#[tauri::command]
fn resolve_link(state: State<'_, AppState>, from: String, href: String, wiki: bool) -> Result<ResolvedLink, String> {
    let ws = current_workspace(&state)?;
    let resolver = Resolver::new(&ws.root, &ws.files);
    let link = if wiki { RawLink::Wiki(href) } else { RawLink::Standard(href) };
    Ok(match resolver.resolve(Path::new(&from), &link) {
        Some(Target::Found(p)) => ResolvedLink::Found(path_string(&p)),
        Some(Target::Missing(p)) => ResolvedLink::Missing(path_string(&p)),
        None => ResolvedLink::Other,
    })
}

/// macOS passes the files opened from the Finder as an event instead of an argument.
/// The event can precede the frontend, which therefore also checks the path when it starts.
#[cfg(target_os = "macos")]
fn open_requested(app: &AppHandle, urls: &[tauri::Url]) {
    let Some(path) = urls.iter().find_map(|url| url.to_file_path().ok()) else { return };
    *lock(&app.state::<AppState>().pending_path) = Some(path);
    let _ = app.emit("open-requested", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial = std::env::args_os()
        .skip(1)
        .find(|a| !a.to_string_lossy().starts_with('-'))
        .map(PathBuf::from);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { pending_path: Mutex::new(initial), ..Default::default() })
        .invoke_handler(tauri::generate_handler![
            take_pending_path,
            open_workspace,
            refresh_workspace,
            read_file,
            write_file,
            link_graph,
            resolve_link
        ])
        .build(tauri::generate_context!())
        .expect("error while running MDViewer")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                open_requested(_app, &urls);
            }
        });
}
