import type { CorpusCase } from "./guard-corpus.js";

const GLOB_QUALIFIERS = [undefined, "writer", "reader", "judge"].flatMap(
  (role) =>
    [
      "ls *(e:'touch pwned':)",
      "echo *(.e:'id':)",
      "cat ?(e:'id':)",
      "ls **/*(+evil)",
      "ls *(N.e:'id':)",
      "echo a(e:'touch p':)",
      "echo {a,b}(e:'touch p':)",
    ].map((input): CorpusCase => {
      const base = {
        tool: "Bash" as const,
        input,
        rule: "unquoted-glob",
      };
      return role === undefined ? base : { ...base, role };
    }),
);

const GLOB_IN_SCRIPT = [undefined, "writer"].flatMap((role) =>
  [`zsh -c "ls *(e:'id':)"`, `bash -c "ls *(+evil)"`].map(
    (input): CorpusCase => {
      const base = { tool: "Bash" as const, input, rule: "unquoted-glob" };
      return role === undefined ? base : { ...base, role };
    },
  ),
);

export const GLOB_CASES: readonly CorpusCase[] = [
  ...GLOB_QUALIFIERS,
  ...GLOB_IN_SCRIPT,
];
