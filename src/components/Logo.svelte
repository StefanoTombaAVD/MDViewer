<script lang="ts">
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 64, class: className = "" }: Props = $props();
  const uid = $props.id();
</script>

<svg class={["logo", className]} width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="{uid}-tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7a63ff" />
      <stop offset="0.55" stop-color="#4b2fe0" />
      <stop offset="1" stop-color="#2a1596" />
    </linearGradient>
    <linearGradient id="{uid}-fold" x1="0.9" y1="0.7" x2="0.1" y2="0.2">
      <stop offset="0" stop-color="#9f97ff" />
      <stop offset="0.6" stop-color="#d9d6ff" />
      <stop offset="1" stop-color="#e6e4ff" />
    </linearGradient>
    <linearGradient id="{uid}-arrow" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffc06a" />
      <stop offset="1" stop-color="#ff5a5f" />
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="232" fill="url(#{uid}-tile)" />
  <path d="M232 716V274L512 518" fill="none" stroke="url(#{uid}-fold)" stroke-width="124" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M792 716V274L512 518" fill="none" stroke="#fff" stroke-width="124" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M396 672H628L512 800Z" fill="url(#{uid}-arrow)" stroke="url(#{uid}-arrow)" stroke-width="64" stroke-linejoin="round" />
</svg>

<style>
  .logo { display: block; flex-shrink: 0; }
</style>
