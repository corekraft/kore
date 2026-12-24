import { basename } from "node:path";

const OPERATORS = new Set([";", "&&", "||", "|", "&", "\n"]);

const isLineJoin = (command: string, i: number): boolean =>
  command[i] === "\\" && command[i + 1] === "\n";

const charBefore = (command: string, i: number): string =>
  isLineJoin(command, i - 2)
    ? charBefore(command, i - 2)
    : (command[i - 1] ?? " ");

const charAfter = (command: string, i: number): string | undefined =>
  isLineJoin(command, i + 1) ? charAfter(command, i + 2) : command[i + 1];

class Splitter {
  readonly segments: string[][] = [];
  private tokens: string[] = [];
  private word = "";
  private inWord = false;
  private quote: string | null = null;

  constructor(private readonly command: string) {}

  run(): string[][] {
    for (let i = 0; i < this.command.length; i++) {
      i = this.step(i);
    }
    this.endSegment();
    return this.segments;
  }

  private endWord(): void {
    if (this.inWord) {
      this.tokens.push(this.word);
    }
    this.word = "";
    this.inWord = false;
  }

  private endSegment(): void {
    this.endWord();
    if (this.tokens.length > 0) {
      this.segments.push(this.tokens);
    }
    this.tokens = [];
  }

  private append(char: string): void {
    this.word += char;
    this.inWord = true;
  }

  private step(i: number): number {
    const char = this.command[i] as string;
    const next = this.command[i + 1];
    if (this.quote) {
      return this.quoted(i, char);
    }
    if (char === "'" || char === '"') {
      this.quote = char;
      this.inWord = true;
    } else if (isLineJoin(this.command, i)) {
      return i + 1;
    } else if (char === "\\" && next !== undefined) {
      this.append(next);
      return i + 1;
    } else if (char === " " || char === "\t") {
      this.endWord();
    } else if (char === "\n" || char === ";") {
      this.endSegment();
    } else if ((char === "&" || char === "|") && next === char) {
      this.endSegment();
      return i + 1;
    } else if (this.isSingleOperator(i, char)) {
      this.endSegment();
    } else if (char === ">" && this.startsRedirect()) {
      this.endWord();
      this.append(char);
    } else {
      this.append(char);
    }
    return i;
  }

  private startsRedirect(): boolean {
    return this.inWord && !/^(?:\d*|&|\d*>|&>)$/.test(this.word);
  }

  private isSingleOperator(i: number, char: string): boolean {
    return (
      (char === "|" && !(this.inWord && this.word.endsWith(">"))) ||
      (char === "&" &&
        charAfter(this.command, i) !== ">" &&
        charBefore(this.command, i) !== ">")
    );
  }

  private quoted(i: number, char: string): number {
    if (char === this.quote) {
      this.quote = null;
    } else if (this.quote === '"' && isLineJoin(this.command, i)) {
      return i + 1;
    } else if (
      char === "\\" &&
      this.quote === '"' &&
      i + 1 < this.command.length
    ) {
      this.word += this.command[i + 1];
      return i + 1;
    } else {
      this.word += char;
    }
    return i;
  }
}

export function splitSegments(command: string): string[][] {
  return new Splitter(command)
    .run()
    .filter(
      (segment) =>
        !(segment.length === 1 && OPERATORS.has(segment[0] as string)),
    );
}

const WRAPPERS = new Set(["sudo", "env", "time", "command", "nohup", "exec"]);

export function commandOf(tokens: readonly string[]): {
  name: string;
  args: string[];
} {
  let index = 0;
  while (
    index < tokens.length &&
    (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index] as string) ||
      WRAPPERS.has(tokens[index] as string))
  ) {
    index++;
  }
  if (index >= tokens.length) {
    return { name: "", args: [] };
  }
  return {
    name: basename(tokens[index] as string),
    args: tokens.slice(index + 1),
  };
}

export const isKore = (name: string, args: readonly string[]): boolean =>
  name === "kore" ||
  (name === "npm" && args.includes("kore")) ||
  (name === "node" && args.some((arg) => arg.endsWith("cli/cli.js")));

export const hasFlag = (args: readonly string[], flag: string): boolean =>
  args.some((arg) => arg === flag || arg.startsWith(`${flag}=`));

export const firstPositional = (args: readonly string[]): string | undefined =>
  args.find((arg) => !arg.startsWith("-"));

export function shellText(command: string): string {
  const heredoc = command.indexOf("<<");
  if (heredoc < 0) {
    return command;
  }
  let i = heredoc;
  while (i < command.length && command[i] !== "\n") {
    i += command[i] === "\\" ? 2 : 1;
  }
  return command.slice(0, i);
}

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

  constructor(private readonly command: string) {}

  run(): RawWord[] {
    for (let i = 0; i < this.command.length; i++) {
      i = this.step(i);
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
    if (char === "'" || char === '"') {
      this.start();
      this.quote = char;
      this.ansi = false;
    } else if (char === "$" && next === "'") {
      this.start();
      this.quote = "'";
      this.ansi = true;
      return i + 1;
    } else if (isLineJoin(this.command, i)) {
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

  private inQuote(i: number, char: string): number {
    if (char === this.quote) {
      this.quote = null;
    } else if (this.quote === '"' && isLineJoin(this.command, i)) {
      return i + 1;
    } else if (
      char === "\\" &&
      (this.quote === '"' || this.ansi) &&
      !isLineJoin(this.command, i)
    ) {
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
    } else if (char === "(" && /[^\s$<>(;&|=]/.test(charBefore(command, i))) {
      const group = command.slice(i + 1).split(")")[0] as string;
      if (/(?:^|[^A-Za-z0-9])\+|e[^A-Za-z0-9]/.test(group)) {
        return `${charBefore(command, i)}(${group})`;
      }
    }
  }
  return undefined;
}

const SCRIPT_SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);

export function scriptOf(segment: readonly string[]): string | undefined {
  const { name, args } = commandOf(segment);
  if (name === "eval") {
    return args.join(" ");
  }
  const at = SCRIPT_SHELLS.has(name)
    ? args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg))
    : -1;
  return at < 0 ? undefined : args[at + 1];
}
