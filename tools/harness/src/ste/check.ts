export type SteRule =
  "sentence-length" | "paragraph-length" | "passive-voice" | "unapproved-word";

export interface SteFinding {
  line: number;
  rule: SteRule;
  message: string;
  excerpt: string;
}

export const PROCEDURAL_WORDS = 20;
export const DESCRIPTIVE_WORDS = 25;
export const PARAGRAPH_SENTENCES = 6;

interface Paragraph {
  line: number;
  procedural: boolean;
  parts: { line: number; text: string }[];
}

interface Sentence {
  line: number;
  text: string;
}

const UNAPPROVED: readonly (readonly [RegExp, string, string])[] = [
  [/\butili[sz](?:e|es|ed|ing)\b/i, "utilize", "use"],
  [/\bin order to\b/i, "in order to", "to"],
  [/\bapproximately\b/i, "approximately", "about"],
  [/\bcommenc(?:e|es|ed|ing)\b/i, "commence", "start"],
  [/\bterminat(?:e|es|ed|ing)\b/i, "terminate", "stop"],
  [/\bprior to\b/i, "prior to", "before"],
  [/\bsubsequent(?:ly)?\b/i, "subsequent", "after"],
  [/\bassist(?:s|ed|ing)?\b/i, "assist", "help"],
  [/\bensur(?:e|es|ed|ing)\b/i, "ensure", "make sure"],
  [/\bobtain(?:s|ed|ing)?\b/i, "obtain", "get"],
  [/\bfacilitat(?:e|es|ed|ing)\b/i, "facilitate", "help"],
  [/\bpurchas(?:e|es|ed|ing)\b/i, "purchase", "buy"],
  [/\bnumerous\b/i, "numerous", "many"],
  [/\bvia\b/i, "via", "through"],
  [/\be\.g\./i, "e.g.", "for example"],
  [/\bi\.e\./i, "i.e.", "that is"],
  [/\betc\./i, "etc.", "a full list"],
];

const IRREGULAR_PARTICIPLES =
  "been|built|chosen|done|drawn|driven|found|given|gone|held|kept|known|left|made|meant|put|read|run|said|seen|sent|set|shown|split|taken|told|written";

const PASSIVE = new RegExp(
  `\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+)?(?:\\w+ed|${IRREGULAR_PARTICIPLES})\\b(?!-)`,
  "i",
);

const LIST_ITEM = /^\s*(?:[-*+]|(\d+)[.)])\s+/;
const SENTENCE_END = /(?<=[.!?])["')\]]*\s+(?=["'([]?[A-Z0-9`])/;

function prose(line: string): string {
  return line
    .replace(/`[^`]*`/g, "CODE")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, "LINK")
    .replace(/^\s*>\s?/, "")
    .replace(/[*_]{1,3}/g, "");
}

function bodyStart(lines: readonly string[]): number {
  if (lines[0]?.trim() !== "---") {
    return 0;
  }
  const close = lines.findIndex(
    (line, index) => index > 0 && line.trim() === "---",
  );
  return close === -1 ? 0 : close + 1;
}

const isBreak = (trimmed: string): boolean =>
  trimmed === "" ||
  trimmed.startsWith("#") ||
  trimmed.startsWith("|") ||
  trimmed.startsWith("<!--") ||
  /^[-*_]{3,}$/.test(trimmed);

class ParagraphReader {
  readonly paragraphs: Paragraph[] = [];
  private current: Paragraph | undefined;
  private fence: string | undefined;

  read(raw: string, line: number): void {
    const trimmed = raw.trim();
    const marker = /^(`{3,}|~{3,})/.exec(trimmed)?.[1];
    if (this.fence !== undefined) {
      if (marker !== undefined && marker[0] === this.fence[0]) {
        this.fence = undefined;
      }
      return;
    }
    if (marker !== undefined || isBreak(trimmed)) {
      this.close();
      this.fence = marker;
      return;
    }
    const item = LIST_ITEM.exec(raw);
    if (item !== null) {
      this.close();
      this.current = {
        line,
        procedural: item[1] !== undefined,
        parts: [{ line, text: prose(raw.slice(item[0].length)) }],
      };
      return;
    }
    this.current ??= { line, procedural: false, parts: [] };
    this.current.parts.push({ line, text: prose(raw) });
  }

  close(): void {
    if (this.current !== undefined) {
      this.paragraphs.push(this.current);
    }
    this.current = undefined;
  }
}

function paragraphsOf(markdown: string): Paragraph[] {
  const lines = markdown.split(/\r?\n/);
  const reader = new ParagraphReader();
  for (let index = bodyStart(lines); index < lines.length; index += 1) {
    reader.read(lines[index] ?? "", index + 1);
  }
  reader.close();
  return reader.paragraphs;
}

function sentencesOf(paragraph: Paragraph): Sentence[] {
  const sentences: Sentence[] = [];
  let pending: Sentence | undefined;
  for (const part of paragraph.parts) {
    const pieces = part.text.split(SENTENCE_END);
    pieces.forEach((piece, index) => {
      const text = piece.trim();
      if (text === "") {
        return;
      }
      if (pending !== undefined && index === 0) {
        pending.text = `${pending.text} ${text}`;
      } else {
        if (pending !== undefined) {
          sentences.push(pending);
        }
        pending = { line: part.line, text };
      }
      if (/[.!?]["')\]]*$/.test(text)) {
        sentences.push(pending);
        pending = undefined;
      }
    });
  }
  if (pending !== undefined) {
    sentences.push(pending);
  }
  return sentences;
}

const wordCount = (text: string): number =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

const excerptOf = (text: string): string =>
  text.length > 80 ? `${text.slice(0, 77)}...` : text;

function sentenceFindings(
  sentence: Sentence,
  procedural: boolean,
): SteFinding[] {
  const found: SteFinding[] = [];
  const excerpt = excerptOf(sentence.text);
  const limit = procedural ? PROCEDURAL_WORDS : DESCRIPTIVE_WORDS;
  const count = wordCount(sentence.text);
  if (count > limit) {
    found.push({
      line: sentence.line,
      rule: "sentence-length",
      message: `${procedural ? "procedural" : "descriptive"} sentence has ${count} words; ASD-STE100 allows ${limit}. Split it.`,
      excerpt,
    });
  }
  const passive = PASSIVE.exec(sentence.text);
  if (passive !== null) {
    found.push({
      line: sentence.line,
      rule: "passive-voice",
      message: `"${passive[0]}" is passive; ASD-STE100 asks for the active voice. Name who does it.`,
      excerpt,
    });
  }
  for (const [pattern, word, approved] of UNAPPROVED) {
    if (pattern.test(sentence.text)) {
      found.push({
        line: sentence.line,
        rule: "unapproved-word",
        message: `"${word}" is not an ASD-STE100 approved word; use "${approved}".`,
        excerpt,
      });
    }
  }
  return found;
}

export function checkSte(markdown: string): SteFinding[] {
  return paragraphsOf(markdown).flatMap((paragraph) => {
    const sentences = sentencesOf(paragraph);
    const found = sentences.flatMap((sentence) =>
      sentenceFindings(sentence, paragraph.procedural),
    );
    if (sentences.length > PARAGRAPH_SENTENCES) {
      found.unshift({
        line: paragraph.line,
        rule: "paragraph-length",
        message: `paragraph has ${sentences.length} sentences; ASD-STE100 allows ${PARAGRAPH_SENTENCES}. Split it.`,
        excerpt: excerptOf(sentences[0]?.text ?? ""),
      });
    }
    return found;
  });
}
