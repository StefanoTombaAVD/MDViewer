<script lang="ts">
  import { dirname } from "../lib/paths";
  import type { RecentItem } from "../lib/recents";
  import { shortcut } from "../lib/shortcuts";
  import Icon from "./Icon.svelte";

  interface Props {
    recents: RecentItem[];
    onopenfile: () => void;
    onopenfolder: () => void;
    onopenrecent: (item: RecentItem) => void;
    onclearrecents: () => void;
  }

  let { recents, onopenfile, onopenfolder, onopenrecent, onclearrecents }: Props = $props();
  let button: HTMLButtonElement;
  let menu: HTMLDivElement;
  let recentsButton: HTMLButtonElement;
  let recentsMenu: HTMLDivElement;
  let open = $state(false);
  let recentsOpen = $state(false);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;

  function items(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLButtonElement>(':scope > [role="menuitem"]:not(:disabled)'));
  }

  function onBeforeToggle(event: ToggleEvent) {
    if (event.newState !== "open") return;
    const rect = button.getBoundingClientRect();
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${rect.bottom + 6}px`;
  }

  function onToggle(event: ToggleEvent) {
    open = event.newState === "open";
    if (open) items(menu)[0]?.focus();
    else clearTimeout(hoverTimer);
  }

  function openRecents(focusFirst: boolean) {
    clearTimeout(hoverTimer);
    if (!recentsMenu.matches(":popover-open")) {
      recentsMenu.showPopover();
      placeRecents();
    }
    if (focusFirst) items(recentsMenu)[0]?.focus();
  }

  function placeRecents() {
    const margin = 8;
    const anchor = recentsButton.getBoundingClientRect();
    const { width, height } = recentsMenu.getBoundingClientRect();
    const fitsBeside = anchor.right + width + margin <= window.innerWidth;
    const left = fitsBeside ? anchor.right + 2 : window.innerWidth - width - margin;
    const top = fitsBeside ? anchor.top - 6 : anchor.bottom + 2;
    recentsMenu.style.left = `${Math.max(margin, left)}px`;
    recentsMenu.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`;
  }

  function onRecentsBeforeToggle(event: ToggleEvent) {
    if (event.newState === "closed" && recentsMenu.contains(document.activeElement)) recentsButton.focus();
  }

  // The delay lets the pointer cross neighbouring items on its way to the submenu.
  function onPointerover(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(hoverTimer);
    const target = event.target as Element;
    if (recentsMenu.contains(target)) return;
    const item = target.closest<HTMLButtonElement>('[role="menuitem"]');
    if (!item) return;
    if (item !== recentsButton) hoverTimer = setTimeout(() => recentsMenu.hidePopover(), 250);
    else if (!item.disabled) hoverTimer = setTimeout(() => openRecents(false), 120);
  }

  function run(action: () => void) {
    menu.hidePopover();
    action();
  }

  function onKeydown(event: KeyboardEvent) {
    // App shortcuts (e.g. Ctrl+O) are handled globally: just get out of the way.
    if (event.ctrlKey || event.metaKey) {
      if (event.key !== "Control" && event.key !== "Meta") menu.hidePopover();
      return;
    }
    if (event.key === "Tab") {
      menu.hidePopover();
      return;
    }
    const inRecents = recentsMenu.contains(document.activeElement);
    if (event.key === "ArrowRight" && document.activeElement === recentsButton) {
      event.preventDefault();
      openRecents(true);
      return;
    }
    if (event.key === "ArrowLeft" && inRecents) {
      event.preventDefault();
      recentsMenu.hidePopover();
      return;
    }
    const all = items(inRecents ? recentsMenu : menu);
    const index = all.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (event.key === "ArrowDown") next = (index + 1) % all.length;
    else if (event.key === "ArrowUp") next = index <= 0 ? all.length - 1 : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = all.length - 1;
    else return;
    event.preventDefault();
    if (!inRecents) recentsMenu.hidePopover();
    all[next]?.focus();
  }
</script>

<button
  bind:this={button}
  class="btn btn-ghost btn-icon"
  popovertarget="file-menu"
  aria-haspopup="menu"
  aria-expanded={open}
  aria-label="Menu"
  title="Menu"
>
  <Icon name="menu" size={18} />
</button>

<div
  bind:this={menu}
  id="file-menu"
  class="menu"
  popover="auto"
  role="menu"
  tabindex="-1"
  aria-label="Menu"
  onbeforetoggle={onBeforeToggle}
  ontoggle={onToggle}
  onkeydown={onKeydown}
  onpointerover={onPointerover}
>
  <button class="menu-item" role="menuitem" tabindex="-1" onclick={() => run(onopenfile)}>
    <Icon name="file" />
    <span class="menu-label">Apri file…</span>
    <span class="menu-shortcut">{shortcut("Mod", "O")}</span>
  </button>
  <button class="menu-item" role="menuitem" tabindex="-1" onclick={() => run(onopenfolder)}>
    <Icon name="folder-open" />
    <span class="menu-label">Apri cartella…</span>
    <span class="menu-shortcut">{shortcut("Mod", "Shift", "O")}</span>
  </button>
  <button
    bind:this={recentsButton}
    class="menu-item"
    role="menuitem"
    tabindex="-1"
    popovertarget="file-menu-recents"
    popovertargetaction="show"
    aria-haspopup="menu"
    aria-expanded={recentsOpen}
    disabled={!recents.length}
    onclick={(event) => openRecents(event.detail === 0)}
  >
    <Icon name="clock" />
    <span class="menu-label">Apri recenti</span>
    <Icon name="chevron-right" size={14} />
  </button>

  <div
    bind:this={recentsMenu}
    id="file-menu-recents"
    class="menu menu-recents"
    popover="auto"
    role="menu"
    tabindex="-1"
    aria-label="Apri recenti"
    onbeforetoggle={onRecentsBeforeToggle}
    ontoggle={(event) => (recentsOpen = event.newState === "open")}
  >
    {#each recents as item (item.path)}
      <button class="menu-item" role="menuitem" tabindex="-1" title={item.path} onclick={() => run(() => onopenrecent(item))}>
        <Icon name={item.kind === "folder" ? "folder" : "file-text"} />
        <span class="menu-label">
          <span class="recent-name">{item.name}</span>
          <span class="recent-path">{dirname(item.path)}</span>
        </span>
      </button>
    {/each}
    <div class="menu-separator" role="separator"></div>
    <button class="menu-item" role="menuitem" tabindex="-1" onclick={() => run(onclearrecents)}>
      <Icon name="x" />
      <span class="menu-label">Cancella recenti</span>
    </button>
  </div>
</div>

<style>
  .menu {
    position: fixed;
    inset: auto;
    width: min(280px, calc(100vw - 24px));
    max-height: calc(100vh - 64px);
    margin: 0;
    padding: 5px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    color: var(--fg);
    box-shadow: var(--shadow-lg);
    overflow-y: auto;
  }
  .menu:focus { outline: none; }
  .menu-recents { width: min(360px, calc(100vw - 24px)); max-height: calc(100vh - 16px); }

  .menu-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 32px;
    padding: 5px 9px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    font-size: var(--text-sm);
    text-align: left;
  }
  .menu-item:disabled { opacity: .5; }
  .menu-item:hover:not(:disabled), .menu-item:focus, .menu-item[aria-expanded="true"] { background: var(--bg-hover); outline: none; }
  .menu-item:focus-visible { background: var(--accent-soft); color: var(--accent-text); }
  .menu-item :global(svg) { color: var(--fg-muted); }
  .menu-label { display: flex; flex: 1 1 auto; flex-direction: column; min-width: 0; line-height: 1.35; }
  .menu-shortcut { flex-shrink: 0; color: var(--fg-subtle); font-size: var(--text-xs); }
  .recent-name, .recent-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .recent-name { font-weight: 500; }
  .recent-path { color: var(--fg-muted); font-size: var(--text-xs); }

  .menu-separator { height: 1px; margin: 5px 4px; background: var(--border); }
</style>
