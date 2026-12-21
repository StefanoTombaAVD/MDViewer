<script lang="ts">
  interface Props {
    text: string;
    kind?: "notice" | "error";
    onclose?: () => void;
  }
  let { text, kind = "notice", onclose }: Props = $props();
</script>

<div class:toast-error={kind === "error"} class="toast" role="status">
  <span>{text}</span>
  {#if onclose}
    <button class="toast-close" onclick={onclose} aria-label="Chiudi avviso">×</button>
  {/if}
</div>

<style>
  .toast { position: fixed; right: 1rem; bottom: 1rem; z-index: 20; display: flex; gap: .75rem; align-items: center; max-width: 34rem; padding: .65rem .8rem; border: 1px solid var(--border); background: var(--bg-elevated); box-shadow: 0 6px 24px rgb(0 0 0 / .18); }
  .toast-error { border-color: var(--danger); }
  .toast-close { border: 0; background: transparent; }
</style>
