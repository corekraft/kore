const WORD_BREAK = new Set([
  " ",
  "\t",
  "\n",
  ";",
  "&",
  "|",
  "(",
  ")",
  "<",
  ">",
]);

const SPECIAL_PARAMETER = /^[?*#@!$0-9-]$/;

export interface RawWord {
  text: string;
  glob: boolean;
  equals: boolean;
}

const SEGMENT_BREAK = new Set([";", "&", "|", "\n"]);

class WordScanner {
  readonly words: RawWord[] = [];
  readonly segments: RawWord[][] = [];
  private segment: RawWord[] = [];
  private word: RawWord | null = null;
  private quote: string | null = null;
  private ansi = false;
  readonly inSingleQuotes: boolean[] = [];

  constructor(
    private readonly command: string,
    private readonly comments = false,
  ) {}

  run(): RawWord[] {
    for (let i = 0; i < this.command.length; i++) {
      const inside = this.quote === "'";
      const last = this.step(i);
      for (let at = i; at <= last; at++) {
        this.inSingleQuotes[at] = inside && this.command[at] !== "'";
      }
      i = last;
    }
    this.end();
    this.breakSegment();
    return this.words;
  }

  private start(): RawWord {
    return (this.word ??= { text: "", glob: false, equals: false });
  }

  private end(): void {
    if (this.word) {
      this.words.push(this.word);
      this.segment.push(this.word);
    }
    this.word = null;
  }

  private breakSegment(): void {
    if (this.segment.length > 0) {
      this.segments.push(this.segment);
    }
    this.segment = [];
  }

  private step(i: number): number {
    const char = this.command[i] as string;
    const next = this.command[i + 1];
    if (this.quote) {
      return this.inQuote(i, char);
    }
    if (this.comments && this.word === null && char === "#") {
      return this.skipComment(i);
    }
    if (char === "'" || char === '"') {
      this.start();
      this.quote = char;
      this.ansi = false;
    } else if (char === "$" && next === "'") {
      this.start();
      this.quote = "'";
      this.ansi = true;
      return i + 1;
    } else if (char === "\\") {
      this.start().text += next ?? "";
      return i + 1;
    } else if (WORD_BREAK.has(char)) {
      this.end();
      if (SEGMENT_BREAK.has(char)) {
        this.breakSegment();
      }
    } else if (char === "$" && SPECIAL_PARAMETER.test(next ?? "")) {
      this.start().text += char + (next ?? "");
      return i + 1;
    } else {
      this.plain(char, next);
    }
    return i;
  }

  private skipComment(i: number): number {
    let last = i;
    while (last + 1 < this.command.length && this.command[last + 1] !== "\n") {
      last++;
    }
    return last;
  }

  private inQuote(i: number, char: string): number {
    if (char === this.quote) {
      this.quote = null;
    } else if (char === "\\" && (this.quote === '"' || this.ansi)) {
      this.start().text += this.command[i + 1] ?? "";
      return i + 1;
    } else {
      this.start().text += char;
    }
    return i;
  }

  private plain(char: string, next: string | undefined): void {
    const current = this.start();
    if (char === "*" || char === "?") {
      current.glob = true;
    }
    if (char === "=" && current.text === "" && /[^\s]/.test(next ?? " ")) {
      current.equals = true;
    }
    current.text += char;
  }
}

export function rawWords(command: string): RawWord[] {
  return new WordScanner(command).run();
}

export function rawSegments(command: string): RawWord[][] {
  const scanner = new WordScanner(command);
  scanner.run();
  return scanner.segments;
}

export function singleQuotedAt(command: string): boolean[] {
  const scanner = new WordScanner(command, true);
  scanner.run();
  return scanner.inSingleQuotes;
}

export function execGlobQualifier(command: string): string | undefined {
  let quote: string | null = null;
  for (let i = 0; i < command.length; i++) {
    const char = command[i] as string;
    if (char === "\\" && quote !== "'") {
      i++;
    } else if (quote) {
      quote = char === quote ? null : quote;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "(" && /[^\s$<>(;&|=]/.test(command[i - 1] ?? " ")) {
      const group = command.slice(i + 1).split(")")[0] as string;
      if (/(?:^|[^A-Za-z0-9])\+|e[^A-Za-z0-9]/.test(group)) {
        return `${command.slice(Math.max(0, i - 1), i)}(${group})`;
      }
    }
  }
  return undefined;
}
