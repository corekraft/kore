import type { ChangedFile } from "./diff.js";
import { allQuiet, testSupport } from "./source-kind.js";

export interface FlagConstant {
  name: string;
  flag: string;
}

const quoted = (name: string) => [`"${name}"`, `'${name}'`, `\`${name}\``];

const IDENTIFIER = /[\w$]+/g;

const identifiersIn = (line: string): string[] => line.match(IDENTIFIER) ?? [];

export function readsFlag(
  files: readonly ChangedFile[],
  constants: readonly FlagConstant[],
): (name: string) => boolean {
  const source = files
    .filter((f) => !allQuiet(f) && !testSupport(f))
    .flatMap((f) => f.added);
  return (name) => {
    const names = constants.filter((c) => c.flag === name).map((c) => c.name);
    return source.some(
      (line) =>
        quoted(name).some((q) => line.includes(q)) ||
        identifiersIn(line).some((id) => names.includes(id)),
    );
  };
}
