function previousNonSpace(text: string, index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    if (!/\s/.test(text.charAt(i))) {
      return i;
    }
  }
  return -1;
}

export function removeMember(text: string, start: number, end: number): string {
  const trailingComma = /^[ \t]*,[ \t]*/.exec(text.slice(end));
  const hasTrailingComma = trailingComma !== null;
  const to = hasTrailingComma ? end + trailingComma[0].length : end;
  const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", to);
  const lineEnd = newline === -1 ? text.length : newline;
  const alone =
    text.slice(lineStart, start).trim() === "" &&
    text.slice(to, lineEnd).trim() === "";
  const comma = previousNonSpace(text, start);
  const takesPrecedingComma = !hasTrailingComma && text.charAt(comma) === ",";
  if (alone) {
    const cut = newline === -1 ? text.length : newline + 1;
    if (takesPrecedingComma) {
      return (
        text.slice(0, comma) +
        text.slice(comma + 1, lineStart) +
        text.slice(cut)
      );
    }
    return text.slice(0, lineStart) + text.slice(cut);
  }
  if (takesPrecedingComma) {
    return text.slice(0, comma) + text.slice(end);
  }
  return text.slice(0, start) + text.slice(to);
}
