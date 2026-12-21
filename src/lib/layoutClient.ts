import { computeLayout, type LayoutRequest, type Positions } from "./layout";
import type { LayoutJobMessage, LayoutReply } from "./layout.worker";

const CACHE_LIMIT = 24;
/** Recently computed layouts (LRU). Module scope, so it survives the Relations view being unmounted. */
const cache = new Map<string, Positions>();

let worker: Worker | null = null;
let workerUnavailable = typeof Worker === "undefined";
let runningId: number | null = null;
let nextId = 1;

function remember(key: string, positions: Positions) {
  cache.delete(key);
  cache.set(key, positions);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
}

function stopWorker() {
  worker?.terminate();
  worker = null;
  runningId = null;
}

function getWorker(): Worker | null {
  if (workerUnavailable) return null;
  try {
    worker ??= new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

export interface LayoutJob {
  cancel(): void;
}

/**
 * Computes `request` off the main thread (cached by `key`). `onPositions` is called with a draft
 * (`final = false`) for large graphs, then with the final positions. Cached layouts are delivered
 * synchronously.
 */
export function requestLayout(key: string, request: LayoutRequest, onPositions: (positions: Positions, final: boolean) => void): LayoutJob {
  const cached = cache.get(key);
  if (cached) {
    remember(key, cached);
    onPositions(cached, true);
    return { cancel() {} };
  }

  const id = nextId++;
  let cancelled = false;
  const finish = (positions: Positions) => {
    remember(key, positions);
    if (!cancelled) onPositions(positions, true);
  };
  // Fallback when workers are unavailable: deferred so that the loading state can paint first.
  const runHere = () =>
    setTimeout(() => {
      if (!cancelled) finish(computeLayout(request));
    }, 16);

  // A busy worker cannot be interrupted: discard it and start a fresh one.
  if (runningId !== null) stopWorker();
  const current = getWorker();
  if (!current) {
    runHere();
    return { cancel: () => (cancelled = true) };
  }
  runningId = id;
  current.onmessage = ({ data }: MessageEvent<LayoutReply>) => {
    if (data.id !== id) return;
    if (data.type === "draft") {
      if (!cancelled) onPositions(data.positions, false);
      return;
    }
    runningId = null;
    if (data.type === "done") finish(data.positions);
    else runHere();
  };
  current.onerror = (event) => {
    event.preventDefault();
    workerUnavailable = true;
    stopWorker();
    runHere();
  };
  current.postMessage({ id, request } satisfies LayoutJobMessage);
  return {
    cancel() {
      cancelled = true;
      if (runningId === id) stopWorker();
    },
  };
}
