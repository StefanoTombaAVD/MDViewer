const isMac = /^Mac/.test(navigator.platform);

/** Labels of the keys of a shortcut, in the order used by the platform. `Mod` is Cmd on macOS and Ctrl elsewhere. */
export function shortcutKeys(...keys: string[]): string[] {
  if (!isMac) return keys.map((key) => ({ Mod: "Ctrl", Shift: "Maiusc" })[key] ?? key);
  // macOS lists Command last among the modifiers: ⇧⌘O.
  const order = (key: string) => ["Shift", "Mod"].indexOf(key) + 1 || 3;
  return [...keys].sort((a, b) => order(a) - order(b)).map((key) => ({ Mod: "⌘", Shift: "⇧" })[key] ?? key);
}

export function shortcut(...keys: string[]): string {
  return shortcutKeys(...keys).join(isMac ? "" : "+");
}
