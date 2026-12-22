# MDViewer

Visualizzatore ed editor desktop di file Markdown, realizzato con **Rust + Tauri 2** e **Svelte 5 + TypeScript**.

## Funzionalità

- Apertura di un **singolo file** o di una **cartella**: i file disponibili sono elencati nella barra laterale sinistra.
  Aprendo un singolo file vengono inclusi anche i file Markdown raggiungibili tramite i suoi collegamenti.
- Menu **☰** nella barra degli strumenti con *Apri file* (Ctrl+O), *Apri cartella* (Ctrl+Maiusc+O) e il
  sottomenu **Apri recenti** con gli ultimi 10 file o cartelle, proposti anche nella schermata di benvenuto.
  Su macOS le scorciatoie usano Cmd al posto di Ctrl.
- Modalità **Modifica**, **Anteprima** e **Affiancato** (editor e anteprima con scorrimento sincronizzato).
- Rendering di diagrammi **Mermaid**, immagini locali, link standard e wiki-link (`[[nota]]`).
  I diagrammi si ingrandiscono in linea (pulsanti +/− o Ctrl+rotellina, trascinamento per spostarsi)
  oppure a **schermo intero** con il pulsante *Espandi* o con doppio clic.
- Vista **Relazioni** tra i file in modalità **Grafo** o **Albero** (collegamenti in uscita/in entrata),
  con i file raggruppati in riquadri tratteggiati per **cartella** (interruttore *Cartelle*).
  Il layout viene calcolato in background (Web Worker) e memorizzato in cache, quindi l'interfaccia
  resta reattiva anche con cartelle di centinaia o migliaia di file: sui grafi grandi compare prima
  una bozza che viene poi rifinita, e il rendering si alleggerisce automaticamente.
- I file con fine riga Windows (CRLF) vengono salvati mantenendo il formato originale.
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

### Risoluzione problemi

- `failed to run 'cargo metadata' ... program not found`: Rust non è installato oppure `cargo` non è nel PATH.
  Installa Rust (`winget install Rustlang.Rustup`), chiudi e riapri il terminale (o VS Code) e verifica con
  `cargo -V` prima di rilanciare `npm run tauri dev`.

## Build dell'installer

```powershell
npm run tauri build
```

Gli installer vengono generati in `src-tauri\target\release\bundle\`.

## Rilasci automatici

- **Test** (`.github/workflows/test.yml`) viene eseguito, su Windows e macOS, per ogni pull request verso `main` o
  `master`.
- **Release** (`.github/workflows/release.yml`) parte quando la pull request viene unita: riesegue i test e, solo se
  passano, pubblica in una nuova release GitHub gli installer per Windows (`.exe` e `.msi`) e macOS (`.dmg`
  universale, per Apple Silicon e Intel).

| Merge su | Release            | Esempio       |
| -------- | ------------------ | ------------- |
| `main`   | release candidate  | `v0.1.0-rc.1` |
| `master` | stabile            | `v0.1.0`      |

Il numero di rc aumenta da solo. Dopo una stabile, la versione successiva incrementa la patch (`0.1.1-rc.1`).
Per passare a una nuova minor o major, aumenta `version` in `src-tauri/tauri.conf.json`.

> L'app per macOS non è notarizzata da Apple: al primo avvio viene bloccata. Per aprirla vai in *Impostazioni di
> Sistema → Privacy e sicurezza* e scegli *Apri comunque*.

## Test e controlli

```powershell
npm test            # test frontend (Vitest)
npm run check       # type-check Svelte/TypeScript
cd src-tauri
cargo test          # test backend Rust
cargo clippy
```
