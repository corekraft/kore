import type { ChangedFile } from "./diff.js";
import { allQuiet, testSupport } from "./source-kind.js";

export type AppDeclarations = ReadonlyMap<string, readonly unknown[]>;

export interface FlagConstant {
  name: string;
  flag: string;
}

const quoted = (name: string) => [`"${name}"`, `'${name}'`, `\`${name}\``];

const IDENTIFIER = /[\w$]+/g;

const identifiersIn = (line: string): string[] => line.match(IDENTIFIER) ?? [];

const SERVICE_LINE = /^service:\s*(["'`])[\w.-]+\1,?$/;

export function readsFlag(
  files: readonly ChangedFile[],
  constants: readonly FlagConstant[],
  skipServiceLine = false,
): (name: string) => boolean {
  const source = files
    .filter((f) => !allQuiet(f) && !testSupport(f))
    .flatMap((f) => f.added);
  const lone = (line: string) =>
    skipServiceLine && SERVICE_LINE.test(line.trim());
  return (name) => {
    const names = constants.filter((c) => c.flag === name).map((c) => c.name);
    return source.some(
      (line) =>
        (!lone(line) && quoted(name).some((q) => line.includes(q))) ||
        identifiersIn(line).some((id) => names.includes(id)),
    );
  };
}
