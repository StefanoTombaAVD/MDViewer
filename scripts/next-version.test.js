import { describe, expect, it } from "vitest";
import { nextVersion } from "./next-version.mjs";

describe("nextVersion", () => {
  it.each([
    ["first rc", "rc", "0.1.0", [], "v0.1.0-rc.1", ""],
    ["numeric rc order", "rc", "0.1.0", ["v0.1.0-rc.9", "v0.1.0-rc.10"], "v0.1.0-rc.11", "v0.1.0-rc.10"],
    ["rc after a stable", "rc", "0.1.0", ["v0.1.0-rc.2", "v0.1.0"], "v0.1.1-rc.1", "v0.1.0"],
    ["rc of a raised version", "rc", "0.2.0", ["v0.1.0", "v0.1.1-rc.4"], "v0.2.0-rc.1", "v0.1.0"],
    ["first stable", "stable", "0.1.0", ["v0.1.0-rc.3"], "v0.1.0", ""],
    ["stable of the current rc", "stable", "0.1.0", ["v0.1.0", "v0.1.1-rc.2"], "v0.1.1", "v0.1.0"],
    ["numeric stable order", "stable", "0.1.0", ["v0.1.9", "v0.1.10"], "v0.1.11", "v0.1.10"],
    ["unrelated tags", "rc", "0.1.0", ["", "v9", "v1.0.0-beta.1"], "v0.1.0-rc.1", ""],
  ])("%s", (_name, channel, configured, tags, tag, previousTag) => {
    expect(nextVersion(channel, configured, tags)).toMatchObject({
      tag,
      previousTag,
      version: tag.slice(1),
    });
  });

  it("gives the MSI a numeric version", () => {
    expect(nextVersion("rc", "0.1.0", ["v0.1.0-rc.1"]).msiVersion).toBe("0.1.0.2");
    expect(nextVersion("stable", "0.1.0", []).msiVersion).toBe("0.1.0");
  });

  it("rejects unknown channels and pre-release configured versions", () => {
    expect(() => nextVersion("beta", "0.1.0", [])).toThrow(/channel/);
    expect(() => nextVersion("rc", "0.1.0-rc.1", [])).toThrow(/x\.y\.z/);
  });
});
