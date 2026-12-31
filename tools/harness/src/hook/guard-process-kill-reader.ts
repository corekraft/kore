import * as match from "./guard-process-kill-tables.js";
import type { Heredoc, Program, Run } from "./guard-process-kill-tables.js";

const programName = (word: string): string =>
  word.split("/").pop() ?? "";

const runsItsInput = (word: string): boolean =>
  match.SHELLS.has(programName(word)) || programName(word) === "ssh";

class ShellReader {
  readonly commands: string[][] = [];
  private words: string[] = [];
  private word: string | undefined;
  private heredocs: Heredoc[] = [];
  private pipeline: string[][] = [];
  private at = 0;

  constructor(private readonly text: string) {}

  read(close = ""): this {
    while (this.at < this.text.length) {
      const char = this.text[this.at++] as string;
      if (char === close) {
        break;
      }
      this.step(char);
    }
    this.endCommand();
    return this;
  }

  quoted(close: string): void {
    this.append("");
    while (this.at < this.text.length) {
      const char = this.text[this.at++] as string;
      if (char === close) {
        return;
      }
      if (char === "\\") {
        const next = this.text[this.at++] ?? "";
        this.append('"\\$`'.includes(next) ? next : char + next);
      } else if (char === "$" || char === "`") {
        this.substitution(char);
      } else {
        this.append(char);
      }
    }
  }

  private upTo(char: string): string {
    const start = this.at;
    const end = this.text.indexOf(char, start);
    this.at = end < 0 ? this.text.length : end;
    return this.text.slice(start, this.at);
  }

  private append(text: string): void {
    this.word = (this.word ?? "") + text;
  }

  private endWord(): void {
    if (this.word !== undefined) {
      this.words.push(this.word);
    }
    this.word = undefined;
  }

  private endCommand(): void {
    this.endWord();
    if (this.words.length > 0) {
      this.commands.push(this.words);
      this.pipeline.push(this.words);
      this.words = [];
    }
  }

  private step(char: string): void {
    const next = this.text[this.at] ?? "";
    const redirects =
      char === "&" && (next === ">" || this.word?.endsWith(">"));
    if (char === " " || char === "\t") {
      this.endWord();
    } else if (char === "\n") {
      this.endCommand();
      this.bodies();
      this.pipeline = [];
    } else if (char === "(") {
      this.endCommand();
      this.nested(")");
    } else if (match.BREAKS.has(char) && !redirects) {
      this.endCommand();
      const piped =
        char === "|" ? next !== "|" : this.text[this.at - 2] === "|";
      this.pipeline = piped ? this.pipeline : [];
    } else if (char === "#" && this.word === undefined) {
      this.upTo("\n");
    } else if (char === "<") {
      this.input();
    } else {
      this.character(char, next);
    }
  }

  private character(char: string, next: string): void {
    if (char === "'") {
      this.append(this.upTo("'"));
      this.at++;
    } else if (char === '"') {
      this.quoted('"');
    } else if (char === "\\") {
      this.at++;
      this.append(next === "\n" ? "" : next);
    } else if (char === "$" || char === "`" || (char === ">" && next === "(")) {
      this.substitution(char);
    } else {
      this.append(char);
    }
  }

  private input(): void {
    const rest = this.text.slice(this.at - 1);
    const heredoc = rest.startsWith("<<<") ? null : match.HEREDOC.exec(rest);
    if (rest.startsWith("<<<")) {
      this.endWord();
      this.words.push("<<<");
      this.at += 2;
    } else if (heredoc) {
      const [all, escape, quote, tag = ""] = heredoc;
      this.endWord();
      const quoted = escape !== "" || quote !== "";
      this.heredocs.push({ tag, quoted, pipeline: this.pipeline });
      this.at += all.length - 1;
    } else if (rest.startsWith("<(")) {
      this.substitution("<");
    } else {
      this.append("<");
    }
  }

  private substitution(char: string): void {
    const start = this.at - 1;
    if (char === "`") {
      this.nested("`");
    } else if (this.text[this.at] === "(") {
      this.at++;
      this.nested(")");
    }
    this.append(this.text.slice(start, this.at));
  }

  private nested(close: string): void {
    const { words, word } = this;
    this.words = [];
    this.word = undefined;
    this.read(close);
    this.words = words;
    this.word = word;
  }

  private bodies(): void {
    for (const { tag, quoted, pipeline } of this.heredocs.splice(0)) {
      const rest = this.text.slice(this.at).split("\n");
      const end = rest.findIndex((line) => line.trim() === tag);
      const body = rest.slice(0, end < 0 ? rest.length : end).join("\n");
      this.at += body.length + (end < 0 ? 0 : (rest[end] ?? "").length + 2);
      if (pipeline.some((words) => words.some(runsItsInput))) {
        this.commands.push(...new ShellReader(body).read().commands);
      } else if (!quoted) {
        const expanded = new ShellReader(body);
        expanded.quoted("");
        this.commands.push(...expanded.commands);
      }
    }
  }
}

function afterOptions(words: string[], from: number, valued: string): number {
  let at = from;
  for (let flag = words[at]; flag?.startsWith("-"); flag = words[at]) {
    at += flag.length === 2 && valued.includes(flag.charAt(1)) ? 2 : 1;
  }
  return at;
}

function program(words: string[]): Program {
  let at = 0;
  let xargs = false;
  for (let word = words[at]; word !== undefined; word = words[at]) {
    const name = programName(word);
    const valued = match.WRAPPERS.get(name);
    const looksUp = name === "command" && /^-[vV]/.test(words[at + 1] ?? "");
    if (match.LEADS.has(word) || match.ASSIGNMENT.test(word)) {
      at++;
    } else if (name === "xargs") {
      xargs = true;
      at = afterOptions(words, at + 1, "InPLdEas");
    } else if (valued !== undefined && !looksUp) {
      at = afterOptions(words, at + 1, valued) + (name === "timeout" ? 1 : 0);
    } else {
      return { name, args: words.slice(at + 1), xargs };
    }
  }
  return { name: "", args: [], xargs };
}

function scripts({ name, args }: Program): string[] {
  if (name === "eval") {
    return [args.join(" ")];
  }
  if (!runsItsInput(name)) {
    return [];
  }
  const fed = args.flatMap((arg, i) =>
    args[i - 1] === "<<<" ? [arg] : ([] as string[]),
  );
  if (name === "ssh") {
    const host = afterOptions(args, 0, match.SSH_VALUED);
    return [args.slice(host + 1).join(" "), ...fed];
  }
  const flag = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg));
  return flag < 0 ? fed : [args[flag + 1] ?? "", ...fed];
}

const withoutData = (text: string): string =>
  match.DATA.reduce((rest, data) => rest.replace(data, ";"), text);

export const runs = (text: string): Run[] =>
  new ShellReader(withoutData(text)).read().commands.flatMap((words) => {
    const found = program(words);
    return [{ ...found, words }, ...scripts(found).flatMap(runs)];
  });

export function bindings({ name, args, words }: Run): [string, string][] {
  if (name === "for") {
    return args.slice(2).map((value) => [args[0] ?? "", value]);
  }
  if (match.READERS.has(name)) {
    return args.map((arg) => [arg, ""]);
  }
  return words.flatMap((word): [string, string][] => {
    const [, variable, value = ""] = match.ASSIGNMENT.exec(word) ?? [];
    return variable === undefined ? [] : [[variable, value]];
  });
}
