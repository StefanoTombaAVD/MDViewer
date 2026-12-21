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
      <stop offset="0" stop-color="#7a78ff" />
      <stop offset="1" stop-color="#3b33c4" />
    </linearGradient>
    <radialGradient id="{uid}-shine" cx="0.22" cy="0.12" r="0.9">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.24" />
      <stop offset="0.55" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="{uid}-badge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34e0c8" />
      <stop offset="1" stop-color="#0f9488" />
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="232" fill="url(#{uid}-tile)" />
  <rect width="1024" height="1024" rx="232" fill="url(#{uid}-shine)" />
  <rect x="244" y="200" width="536" height="648" rx="64" fill="#1e1a6b" opacity="0.22" />
  <rect x="236" y="176" width="536" height="648" rx="64" fill="#ffffff" />
  <path d="M322 596V392l98 116 98-116v204" fill="none" stroke="#4f46e5" stroke-width="62" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M624 392v196M566 534l58 60 58-60" fill="none" stroke="#4f46e5" stroke-width="62" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M322 700h196" stroke="#c7cbff" stroke-width="40" stroke-linecap="round" />
  <circle cx="770" cy="776" r="150" fill="url(#{uid}-badge)" stroke="#3f38c8" stroke-width="30" />
  <path d="M716 816L772 724L830 800Z" fill="none" stroke="#ffffff" stroke-width="20" stroke-linejoin="round" />
  <circle cx="716" cy="816" r="30" fill="#ffffff" />
  <circle cx="772" cy="724" r="30" fill="#ffffff" />
  <circle cx="830" cy="800" r="30" fill="#ffffff" />
</svg>

<style>
  .logo { display: block; flex-shrink: 0; }
</style>
