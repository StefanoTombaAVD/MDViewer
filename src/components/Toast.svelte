<script lang="ts">
  import { fly } from "svelte/transition";
  import Icon from "./Icon.svelte";

  interface Props {
    text: string;
    kind?: "notice" | "error";
    onclose?: () => void;
  }
  let { text, kind = "notice", onclose }: Props = $props();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
</script>

<div
  class={["toast", kind === "error" && "toast-error"]}
  role={kind === "error" ? "alert" : "status"}
  transition:fly|global={{ y: 14, duration: reduced ? 0 : 200 }}
>
  <span class="toast-icon"><Icon name={kind === "error" ? "alert" : "info"} size={18} /></span>
  <span class="toast-text">{text}</span>
  {#if onclose}
    <button class="toast-close" onclick={onclose} aria-label="Chiudi avviso" title="Chiudi">
      <Icon name="x" size={14} />
    </button>
  {/if}
</div>

<style>
  .toast {
    position: fixed;
    right: 18px;
    bottom: 18px;
    z-index: 40;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    width: max-content;
    max-width: min(420px, calc(100vw - 36px));
    padding: 11px 10px 11px 12px;
    border: 1px solid var(--border);
    border-left: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-lg);
    color: var(--fg);
    font-size: var(--text-base);
    line-height: 1.45;
  }
  .toast-icon { display: grid; place-items: center; color: var(--accent); }
  .toast-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  .toast-error { border-left-color: var(--danger); }
  .toast-error .toast-icon { color: var(--danger); }
  .toast-close {
    display: grid;
    place-items: center;
    flex: 0 0 22px;
    height: 22px;
    margin: -1px 0 0 4px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--fg-muted);
    transition: background-color var(--duration) var(--ease), color var(--duration) var(--ease);
  }
  .toast-close:hover { background: var(--bg-hover); color: var(--fg); }
</style>
