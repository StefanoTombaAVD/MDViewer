import { afterEach, describe, expect, it, vi } from "vitest";

async function load(platform: string) {
  vi.resetModules();
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  return import("./shortcuts");
}

afterEach(() => vi.restoreAllMocks());

describe("shortcut", () => {
  it("uses Ctrl and Maiusc on Windows", async () => {
    const { shortcut, shortcutKeys } = await load("Win32");
    expect(shortcut("Mod", "Shift", "O")).toBe("Ctrl+Maiusc+O");
    expect(shortcutKeys("Mod", "1")).toEqual(["Ctrl", "1"]);
  });

  it("uses the symbols in the system order on macOS", async () => {
    const { shortcut, shortcutKeys } = await load("MacIntel");
    expect(shortcut("Mod", "Shift", "O")).toBe("⇧⌘O");
    expect(shortcutKeys("Mod", "1")).toEqual(["⌘", "1"]);
  });
});
