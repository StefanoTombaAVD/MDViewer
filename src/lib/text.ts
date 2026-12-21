export type Eol = "\n" | "\r\n";

/** Line ending used by `text` (the first one found; LF when there are no line breaks). */
export function detectEol(text: string): Eol {
  const index = text.indexOf("\n");
  return index > 0 && text[index - 1] === "\r" ? "\r\n" : "\n";
}

/** Normalizes CRLF/CR line endings to LF, as CodeMirror does. */
export function toLf(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** Converts LF line endings back to `eol`. */
export function fromLf(text: string, eol: Eol): string {
  return eol === "\n" ? text : text.replace(/\n/g, eol);
}
