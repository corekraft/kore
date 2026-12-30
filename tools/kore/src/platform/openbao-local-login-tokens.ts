const tokenPatterns: readonly RegExp[] = [
  /\bhv[sbr]\.\S+/g,
  /\b[sbr]\.[\w-]{20,}/g,
  /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g,
];

export function replaceTokens(text: string, replacement: string): string {
  return tokenPatterns.reduce(
    (kept, pattern) => kept.replace(pattern, replacement),
    text,
  );
}

export function holdsSecret(text: string, held: readonly string[]): boolean {
  if (held.some((value) => value !== "" && text.includes(value))) {
    return true;
  }
  return tokenPatterns.some((pattern) => text.search(pattern) !== -1);
}
