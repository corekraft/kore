import { block, type Finding } from "./guard-verdict.js";

const HEREDOC = /^<<-?[ \t]*(\\?)(['"]?)([A-Za-z_][\w-]*)\2/;
const BREAKS = new Set(";&|)");
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "su"]);

const programName = (word: string): string => word.split("/").pop() ?? "";

const runsItsInput = (word: string): boolean =>
  SHELLS.has(programName(word)) || programName(word) === "ssh";

interface Heredoc {
  tag: string;
  quoted: boolean;
  owner: string[];
}

class ShellReader {
  readonly commands: string[][] = [];
  private words: string[] = [];
  private word: string | undefined;
  private heredocs: Heredoc[] = [];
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
    } else if (char === "(") {
      this.endCommand();
      this.nested(")");
    } else if (BREAKS.has(char) && !redirects) {
      this.endCommand();
    } else if (char === "#" && this.word === undefined) {
      const end = this.text.indexOf("\n", this.at);
      this.at = end < 0 ? this.text.length : end;
    } else if (char === "<") {
      this.input();
    } else {
      this.character(char, next);
    }
  }

  private character(char: string, next: string): void {
    if (char === "'") {
      const end = this.text.indexOf("'", this.at);
      const stop = end < 0 ? this.text.length : end;
      this.append(this.text.slice(this.at, stop));
      this.at = stop + 1;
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
    const heredoc = rest.startsWith("<<<") ? null : HEREDOC.exec(rest);
    if (rest.startsWith("<<<")) {
      this.endWord();
      this.words.push("<<<");
      this.at += 2;
    } else if (heredoc) {
      const [all, escape, quote, tag = ""] = heredoc;
      this.endWord();
      const quoted = escape !== "" || quote !== "";
      this.heredocs.push({ tag, quoted, owner: this.words });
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
    for (const { tag, quoted, owner } of this.heredocs.splice(0)) {
      const lines: string[] = [];
      while (this.at < this.text.length) {
        const end = this.text.indexOf("\n", this.at);
        const stop = end < 0 ? this.text.length : end;
        const line = this.text.slice(this.at, stop);
        this.at = stop + 1;
        if (line.trim() === tag) {
          break;
        }
        lines.push(line);
      }
      const body = lines.join("\n");
      if (owner.some(runsItsInput)) {
        this.commands.push(...new ShellReader(body).read().commands);
      } else if (!quoted) {
        const expanded = new ShellReader(body);
        expanded.quoted("");
        this.commands.push(...expanded.commands);
      }
    }
  }
}

const SEARCHES = new Set(["pgrep", "pidof", "ps", "lsof"]);
const BY_NAME = new Set(["pkill", "killall"]);
const LEADS = new Set("if then elif else while until do ! { --".split(" "));
const WRAPPERS = new Map(
  Object.entries({
    sudo: "ughpCDRTU",
    env: "uCS",
    nice: "n",
    ionice: "cnp",
    timeout: "sk",
    stdbuf: "ioe",
    exec: "a",
    time: "fo",
    command: "",
    builtin: "",
    nohup: "",
    setsid: "",
    busybox: "",
  }),
);
const SSH_VALUED = "bcDEeFIiJLlmOopQRSWw";
const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/;
const SIGNAL = /^-(?:\d+|[A-Z]+|s|n|-)?$/;
const REDIRECT = /^\d*(?:[<>]|&>)/;
const BARE_REDIRECT = /^\d*(?:>>?|<|&>>?)$/;
const PROCESS_ID = /^(?:\d+|%.*|\$[!$])$/;

interface Program {
  name: string;
  args: string[];
  xargs: boolean;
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
    const valued = WRAPPERS.get(name);
    const looksUp = name === "command" && /^-[vV]/.test(words[at + 1] ?? "");
    if (LEADS.has(word) || ASSIGNMENT.test(word)) {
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
    const host = afterOptions(args, 0, SSH_VALUED);
    return [args.slice(host + 1).join(" "), ...fed];
  }
  const flag = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg));
  return flag < 0 ? fed : [args[flag + 1] ?? "", ...fed];
}

const programs = (text: string): Program[] =>
  new ShellReader(text).read().commands.flatMap((words) => {
    const found = program(words);
    return [found, ...scripts(found).flatMap(programs)];
  });

const searches = ({ name, args }: Program): boolean =>
  SEARCHES.has(name) &&
  !(name === "ps" && args.some((arg) => arg === "-p" || arg === "--pid"));

function targets(args: string[]): string[] {
  return args.filter((arg, i) => {
    const before = args[i - 1] ?? "";
    return !(
      SIGNAL.test(arg) ||
      REDIRECT.test(arg) ||
      before === "-s" ||
      before === "-n" ||
      BARE_REDIRECT.test(before)
    );
  });
}

const killsUnnamed = ({ name, args, xargs }: Program): boolean =>
  name === "kill" &&
  !args.some((arg) => /^-[0lL]$/.test(arg)) &&
  (xargs || targets(args).some((target) => !PROCESS_ID.test(target)));

const refusal = (what: string, run: string): Finding =>
  block(
    "process-kill",
    `${what} stops each process that matches, also the sessions of other lanes. ` +
      `Instead, stop your own background command by its task id, or run \`kill <pid>\` with the pid that you started${run}. ` +
      "If you do not know the pid, ask your lead.",
  );

export function checkProcessKill(command: string): Finding {
  const found = programs(command);
  const named = found.find(({ name }) => BY_NAME.has(name));
  if (named) {
    return refusal(`\`${named.name}\``, " (`pid=$!`)");
  }
  return found.some(searches) && found.some(killsUnnamed)
    ? refusal(
        "`kill` fed by a process search",
        ", in a command that runs no process search",
      )
    : null;
}
