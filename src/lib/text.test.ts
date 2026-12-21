import { describe, expect, it } from "vitest";
import { detectEol, fromLf, toLf } from "./text";

describe("line endings", () => {
  it("detects CRLF and LF files", () => {
    expect(detectEol("# A\r\nB\r\n")).toBe("\r\n");
    expect(detectEol("# A\nB\n")).toBe("\n");
    expect(detectEol("single line")).toBe("\n");
  });

  it("round-trips a CRLF file through the LF editor representation", () => {
    const disk = "# Title\r\n\r\ntext\r\n";
    const edited = toLf(disk);
    expect(edited).toBe("# Title\n\ntext\n");
    expect(fromLf(edited, detectEol(disk))).toBe(disk);
  });

  it("normalizes lone CR line endings", () => {
    expect(toLf("a\rb")).toBe("a\nb");
  });
});
