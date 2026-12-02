export interface HarnessMention {
  readonly line: number;
  readonly words: readonly string[];
  readonly flags: readonly string[];
}

const CALL =
  /(?<=^|[\s;&|(])(?:[\w./-]*\/)?harness\.(?:mjs|sh)(?=\s|$)|(?<=^\s*|[;&|(]\s*)harness(?=\s|$)/g;
const FENCE = /^\s*```/;
const CODE_SPAN = /`([^`]+)`/g;
const FLAG = /(?:^|\s|\[)--([a-z][\w-]*)/g;

function wordsAfter(segment: string, from: number): string[] {
  const words: string[] = [];
  const word = /\s+([a-z][a-z0-9-]*)(?=\s|$)/y;
  word.lastIndex = from;
  for (
    let m = word.exec(segment);
    m !== null && words.length < 2;
    m = word.exec(segment)
  ) {
    words.push(m[1] ?? "");
  }
  return words;
}

function mentionsIn(code: string, line: number): HarnessMention[] {
  const calls = [...code.matchAll(CALL)];
  return calls.map((call, i) => {
    const start = call.index ?? 0;
    const end = calls[i + 1]?.index ?? code.length;
    const segment = code.slice(start, end);
    const from = call[0].length;
    const flags = [...segment.slice(from).matchAll(FLAG)]
      .map((m) => m[1] ?? "")
      .filter((flag) => flag !== "help");
    return { line, words: wordsAfter(segment, from), flags };
  });
}

export function harnessMentions(markdown: string): HarnessMention[] {
  const mentions: HarnessMention[] = [];
  let fenced = false;
  markdown.split("\n").forEach((text, index) => {
    if (FENCE.test(text)) {
      fenced = !fenced;
      return;
    }
    const codes = fenced
      ? [text]
      : [...text.matchAll(CODE_SPAN)].map((m) => m[1] ?? "");
    for (const code of codes) {
      mentions.push(...mentionsIn(code, index + 1));
    }
  });
  return mentions;
}
