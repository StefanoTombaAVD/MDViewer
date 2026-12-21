export interface Transform {
  scale: number;
  x: number;
  y: number;
}

export const IDENTITY: Transform = { scale: 1, x: 0, y: 0 };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Scales by `factor` keeping the point (`cx`, `cy`) of the viewport fixed under the cursor. */
export function zoomAt(t: Transform, factor: number, cx: number, cy: number, min: number, max: number): Transform {
  const scale = clamp(t.scale * factor, min, max);
  const ratio = scale / t.scale;
  return { scale, x: cx - (cx - t.x) * ratio, y: cy - (cy - t.y) * ratio };
}

/** Transform that fits a `width`×`height` content box centered inside the viewport. */
export function fitTransform(width: number, height: number, viewW: number, viewH: number, padding: number, max: number): Transform {
  if (width <= 0 || height <= 0) return IDENTITY;
  const scale = Math.min(max, (viewW - padding * 2) / width, (viewH - padding * 2) / height);
  return { scale, x: (viewW - width * scale) / 2, y: (viewH - height * scale) / 2 };
}

export interface PanZoomOptions {
  min: number;
  max: number;
  /** When true the wheel zooms only while Ctrl/Cmd is held (plain wheel scrolls the page). */
  requireModifier: boolean;
  /** When true dragging is allowed only once the content is zoomed or moved. */
  panOnlyWhenTransformed: boolean;
  onchange?: (t: Transform) => void;
}

export interface PanZoom {
  get(): Transform;
  set(t: Transform): void;
  /** Zooms around the viewport center. */
  zoomBy(factor: number): void;
  destroy(): void;
}

/** Applies wheel zoom and drag panning of `content` (transform-origin 0 0) inside `viewport`. */
export function createPanZoom(viewport: HTMLElement, content: HTMLElement, options: PanZoomOptions): PanZoom {
  let t: Transform = { ...IDENTITY };
  let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null = null;

  content.style.transformOrigin = "0 0";

  function isTransformed() {
    return t.scale !== 1 || t.x !== 0 || t.y !== 0;
  }

  function apply(next: Transform) {
    t = next;
    content.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.scale})`;
    viewport.classList.toggle("is-transformed", isTransformed());
    options.onchange?.(t);
  }

  function onWheel(event: WheelEvent) {
    if (options.requireModifier && !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const factor = Math.exp(-clamp(event.deltaY, -100, 100) * 0.0025);
    apply(zoomAt(t, factor, event.clientX - rect.left, event.clientY - rect.top, options.min, options.max));
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    if (options.panOnlyWhenTransformed && !isTransformed()) return;
    if ((event.target as Element).closest("button, a")) return;
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: t.x, y: t.y, moved: false };
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("is-panning");
    }
    apply({ scale: t.scale, x: drag.x + dx, y: drag.y + dy });
  }

  function onPointerUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.moved) viewport.releasePointerCapture?.(event.pointerId);
    drag = null;
    viewport.classList.remove("is-panning");
  }

  viewport.addEventListener("wheel", onWheel, { passive: false });
  viewport.addEventListener("pointerdown", onPointerDown);
  viewport.addEventListener("pointermove", onPointerMove);
  viewport.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("pointercancel", onPointerUp);

  return {
    get: () => t,
    set: apply,
    zoomBy(factor) {
      apply(zoomAt(t, factor, viewport.clientWidth / 2, viewport.clientHeight / 2, options.min, options.max));
    },
    destroy() {
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("pointerdown", onPointerDown);
      viewport.removeEventListener("pointermove", onPointerMove);
      viewport.removeEventListener("pointerup", onPointerUp);
      viewport.removeEventListener("pointercancel", onPointerUp);
    },
  };
}
