export const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const PREFIX_WORDS = new Set([
  "then",
  "do",
  "else",
  "elif",
  "if",
  "while",
  "until",
  "!",
  "{",
  "}",
  "(",
  ")",
  "builtin",
  "command",
  "time",
]);
const REDIRECT = /^\d*(>>?|<<?|>&|<&|&>>?|>\|)/;

export function isLeadingPrefix(word: string): boolean {
  return ASSIGNMENT.test(word) || PREFIX_WORDS.has(word);
}

export function commandAt(words: readonly string[]): number | undefined {
  let at = 0;
  while (at < words.length) {
    const word = words[at] ?? "";
    const redirect = REDIRECT.exec(word);
    if (redirect !== null) {
      at += redirect[0] === word ? 2 : 1;
    } else if (
      ASSIGNMENT.test(word) ||
      PREFIX_WORDS.has(word) ||
      word.startsWith("-")
    ) {
      at += 1;
    } else {
      return at;
    }
  }
  return undefined;
}
