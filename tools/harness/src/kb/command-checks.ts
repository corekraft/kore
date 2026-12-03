import { harnessMentions, type HarnessMention } from "../help/index.js";
import type { CommandTable } from "../runtime/index.js";
import { checkedLines } from "./command-scope.js";
import { finding, type Finding } from "./markdown.js";
import { nearest } from "./nearest.js";
import { sourceTexts } from "./source-texts.js";

const GLOBAL_FLAGS = ["json"];

const own = <T>(
  table: Readonly<Record<string, T>>,
  key: string,
): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

function namesOf(commands: CommandTable): string[] {
  return Object.entries(commands).flatMap(([domain, table]) =>
    Object.keys(table).map((name) =>
      name === "" ? domain : `${domain} ${name}`,
    ),
  );
}

function mentionProblems(
  file: string,
  mention: HarnessMention,
  commands: CommandTable,
  names: readonly string[],
): Finding[] {
  const { line, flags } = mention;
  const [domain, name] = mention.words;
  if (domain === undefined) {
    return [];
  }
  const reference = mention.words.join(" ");
  const table = own(commands, domain);
  if (table !== undefined && name === undefined) {
    return [];
  }
  const command =
    table === undefined || name === undefined ? undefined : own(table, name);
  if (command === undefined) {
    const near = nearest(reference, names);
    return [
      finding(
        file,
        line,
        `harness ${reference} is not a harness command`,
        near === undefined
          ? "run harness --help to list the commands"
          : `use harness ${near}, the nearest real command`,
      ),
    ];
  }
  const declared = [...Object.keys(command.options ?? {}), ...GLOBAL_FLAGS];
  return flags
    .filter((flag) => !declared.includes(flag))
    .map((flag) => {
      const near = nearest(flag, declared);
      return finding(
        file,
        line,
        `harness ${reference} has no --${flag} flag`,
        near === undefined
          ? `run harness ${reference} --help to list its flags`
          : `use --${near}, a flag it declares`,
      );
    });
}

export function commandProblems(
  file: string,
  text: string,
  commands: CommandTable,
): Finding[] {
  const checked = checkedLines(file, text);
  const names = namesOf(commands);
  return harnessMentions(text)
    .filter((mention) => checked(mention.line))
    .flatMap((mention) => mentionProblems(file, mention, commands, names));
}

function isHarnessSource(file: string): boolean {
  return (
    file.startsWith("tools/harness/src/") &&
    file.endsWith(".ts") &&
    !file.endsWith(".spec.ts")
  );
}

export function sourceProblems(
  file: string,
  text: string,
  commands: CommandTable,
): Finding[] {
  const names = namesOf(commands);
  return sourceTexts(text).flatMap((literal) =>
    harnessMentions(literal.text)
      .map((mention) => ({ ...mention, line: mention.line + literal.line - 1 }))
      .flatMap((mention) => mentionProblems(file, mention, commands, names)),
  );
}

export interface CommandDeps {
  commands?(): CommandTable | undefined;
}

export interface CommandTree extends CommandDeps {
  read(path: string): string | null;
}

export function commandFindings(
  tree: CommandTree,
  files: readonly string[],
): Finding[] {
  const commands = tree.commands?.();
  if (commands === undefined) {
    return [];
  }
  return files
    .filter((name) => name.endsWith(".md") || isHarnessSource(name))
    .flatMap((file) => {
      const text = tree.read(file);
      if (text === null) {
        return [];
      }
      return file.endsWith(".md")
        ? commandProblems(file, text, commands)
        : sourceProblems(file, text, commands);
    });
}
