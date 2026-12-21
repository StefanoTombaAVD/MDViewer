<script lang="ts" module>
  const circle = (cx: number, cy: number, r: number) =>
    `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const rect = (x: number, y: number, w: number, h: number, r: number) =>
    `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

  const FILE_OUTLINE = "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z";
  const FILE_FOLD = "M14 3v4a1 1 0 0 0 1 1h4";

  export const ICONS = {
    menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
    clock: [circle(12, 12, 8.5), "M12 7.5V12l3 2"],
    file: [FILE_OUTLINE, FILE_FOLD],
    "file-text": [FILE_OUTLINE, FILE_FOLD, "M9 13h6", "M9 17h4"],
    markdown: [rect(2.5, 5.5, 19, 13, 2.5), "M6 15V9l2.5 3L11 9v6", "M16.5 9v6", "M14.5 13l2 2 2-2"],
    folder: ["M3.5 7.5a2 2 0 0 1 2-2h3.4c.5 0 1 .2 1.4.6l1.3 1.4h6.9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"],
    "folder-open": [
      "M4 17.5V7.5a2 2 0 0 1 2-2h3c.5 0 1 .2 1.4.6l1.3 1.4H17a2 2 0 0 1 2 2v1",
      "M4 17.5l2.1-5.3a1.6 1.6 0 0 1 1.5-1h12.2a1 1 0 0 1 .9 1.4l-2.2 5.3a1.6 1.6 0 0 1-1.5 1.1H5.4A1.4 1.4 0 0 1 4 17.5z",
    ],
    refresh: ["M19.5 12a7.5 7.5 0 0 1-13 5.1", "M4.5 12a7.5 7.5 0 0 1 13-5.1", "M17.8 3.5v3.6h-3.6", "M6.2 20.5v-3.6h3.6"],
    save: [
      "M5 5a1.5 1.5 0 0 1 1.5-1.5h9.4L20.5 8v10.5A1.5 1.5 0 0 1 19 20H6.5A1.5 1.5 0 0 1 5 18.5z",
      "M8.5 3.5v4h6v-4",
      "M8.5 20v-5.5h8V20",
    ],
    edit: ["M15.3 4.7a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z", "M13.5 6.5l3 3", "M13 20h7"],
    columns: [rect(3.5, 4.5, 17, 15, 2.5), "M12 4.5v15"],
    eye: ["M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z", circle(12, 12, 2.8)],
    graph: [circle(6, 6.5, 2.5), circle(18, 9, 2.5), circle(9.5, 18, 2.5), "M8.4 7l7.2 1.5", "M7 8.9l1.6 6.7", "M16.2 10.8l-4.9 5.4"],
    tree: [rect(9, 3, 6, 5, 1.2), rect(3, 16, 6, 5, 1.2), rect(15, 16, 6, 5, 1.2), "M12 8v4", "M6 16v-1.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2V16"],
    search: [circle(11, 11, 6.5), "M20 20l-4.3-4.3"],
    "chevron-right": ["M9.5 6l6 6-6 6"],
    "chevron-down": ["M6 9.5l6 6 6-6"],
    link: ["M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
    "arrow-out": ["M7 17L17 7", "M9 7h8v8"],
    "arrow-in": ["M17 7L7 17", "M15 17H7V9"],
    x: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
    fit: ["M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9", "M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9", "M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15", "M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15", rect(9, 9, 6, 6, 1)],
    info: [circle(12, 12, 9), "M12 11v5", "M12 7.8v.2"],
    alert: [circle(12, 12, 9), "M12 7.5v5.5", "M12 16.3v.2"],
    check: ["M5 12.5l4.5 4.5L19 7.5"],
    upload: ["M12 15V4.5", "M7.5 9L12 4.5 16.5 9", "M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"],
    keyboard: [rect(2.5, 6, 19, 12, 2), "M6.5 10h.01", "M10 10h.01", "M13.5 10h.01", "M17 10h.01", "M8 14h8"],
    "zoom-in": [circle(10.5, 10.5, 6.5), "M20 20l-4.8-4.8", "M7.8 10.5h5.4", "M10.5 7.8v5.4"],
    "zoom-out": [circle(10.5, 10.5, 6.5), "M20 20l-4.8-4.8", "M7.8 10.5h5.4"],
    expand: ["M14 4h6v6", "M20 4l-6.5 6.5", "M10 20H4v-6", "M4 20l6.5-6.5"],
  } satisfies Record<string, string[]>;

  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    size?: number;
    strokeWidth?: number;
    class?: string;
    /** When set the icon is announced; otherwise it is decorative. */
    label?: string;
  }
  let { name, size = 16, strokeWidth = 1.8, class: className = "", label }: Props = $props();
</script>

<svg
  class={["icon", className]}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
  focusable="false"
>
  {#each ICONS[name] as d}
    <path {d} />
  {/each}
</svg>

<style>
  .icon { display: block; flex-shrink: 0; }
</style>
