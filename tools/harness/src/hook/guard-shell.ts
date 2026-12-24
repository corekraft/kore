import { basename } from "node:path";
import { charAfter, charBefore, isLineJoin } from "./guard-shell-words.js";

const OPERATORS = new Set([";", "&&", "||", "|", "&", "\n"]);
const OPEN_CHARS = /[$`*?[\]{}]/;
const TILDE_OPENS = /^(?:[A-Za-z_]\w*=(?:.*:)?)?$/;

export interface OpenSegment {
  words: string[];
  open: boolean[];
  andFollows?: boolean;
  grouped?: boolean;
}

class Splitter {
  readonly segments: OpenSegment[] = [];
  private tokens: string[] = [];
  private tokenOpen: boolean[] = [];
  private word = "";
  private inWord = false;
  private open = false;
  private quote: string | null = null;

  constructor(private readonly command: string) {}

  run(): OpenSegment[] {
    for (let i = 0; i < this.command.length; i++) {
      i = this.step(i);
    }
    this.endSegment();
    return this.segments;
  }

  private endWord(): void {
    if (this.inWord) {
      this.tokens.push(this.word);
      this.tokenOpen.push(this.open);
    }
    this.word = "";
    this.inWord = false;
    this.open = false;
  }

  private endSegment(andFollows = false): void {
    this.endWord();
    if (this.tokens.length > 0) {
      this.segments.push({
        words: this.tokens,
        open: this.tokenOpen,
        andFollows,
      });
    }
    this.tokens = [];
    this.tokenOpen = [];
  }

  private append(char: string, unquoted = false): void {
    this.open ||=
      unquoted &&
      (OPEN_CHARS.test(char) || (char === "~" && TILDE_OPENS.test(this.word)));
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
      this.endSegment(char === "&");
      return i + 1;
    } else if (this.isSingleOperator(i, char)) {
      this.endSegment();
    } else if (char === ">" && this.startsRedirect()) {
      this.endWord();
      this.append(char);
    } else {
      this.append(char, true);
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
      if (this.quote === '"' && /[$`]/.test(char)) {
        this.open = true;
      }
      this.word += char;
    }
    return i;
  }
}

export function splitSegments(command: string): string[][] {
  return splitOpenSegments(command).map((segment) => segment.words);
}

export function splitOpenSegments(command: string): OpenSegment[] {
  return new Splitter(command)
    .run()
    .filter(
      (segment) =>
        !(
          segment.words.length === 1 &&
          OPERATORS.has(segment.words[0] as string)
        ),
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

export {
  execGlobQualifier,
  rawSegments,
  rawWords,
  type RawWord,
} from "./guard-shell-words.js";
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
