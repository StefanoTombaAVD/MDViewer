# MDViewer

Visualizzatore ed editor desktop di file Markdown, realizzato con **Rust + Tauri 2** e **Svelte 5 + TypeScript**.

## Funzionalità

- Apertura di un **singolo file** o di una **cartella**: i file disponibili sono elencati nella barra laterale sinistra.
  Aprendo un singolo file vengono inclusi anche i file Markdown raggiungibili tramite i suoi collegamenti.
- Modalità **Modifica**, **Anteprima** e **Affiancato** (editor e anteprima con scorrimento sincronizzato).
- Rendering di diagrammi **Mermaid**, immagini locali, link standard e wiki-link (`[[nota]]`).
- Vista **Relazioni** tra i file in modalità **Grafo** o **Albero** (collegamenti in uscita/in entrata).
- Pannello *Collegamenti* con link in uscita e backlink del file corrente.
- Aggiornamento automatico quando i file cambiano su disco, tema chiaro/scuro automatico.

## Prerequisiti

- [Node.js](https://nodejs.org/) 22+
- [Rust](https://rustup.rs/) (toolchain stable MSVC su Windows) e i
  [prerequisiti di Tauri](https://v2.tauri.app/start/prerequisites/) (Build Tools C++ e WebView2 su Windows)

## Avvio

```powershell
npm install
npm run tauri dev
```

Per aprire subito un file o una cartella:

```powershell
npm run tauri dev -- -- "C:\percorso\cartella"
```

> `npm run dev` avvia solo il server web (Vite) senza la finestra desktop.

## Build dell'installer

```powershell
npm run tauri build
```

Gli installer vengono generati in `src-tauri\target\release\bundle\`.

## Test e controlli

```powershell
npm test            # test frontend (Vitest)
npm run check       # type-check Svelte/TypeScript
cd src-tauri
cargo test          # test backend Rust
cargo clippy
```
