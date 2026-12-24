import { describe, expect, it } from "vitest";
import { evaluate, type GuardContext } from "../../src/hook/index.js";

const writer = {
  root: "/repo",
  cwd: "/repo",
  home: "/home/test",
  role: "writer",
  globMatches: () => Promise.resolve(false),
  modeOf: () => "enforce",
  denyRules: [],
  readFile: () =>
    Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" })),
} as unknown as GuardContext;

const LAUNCH = "harness harness heavy-run --";

const MERGE = "gh pr merge 12 --squash";
const PUSH = "git push origin main";
const WRITE = "echo x > /home/agent/zz";

const ALL = [MERGE, PUSH, WRITE];
const MERGE_AND_PUSH = [MERGE, PUSH];
const WRITE_ONLY = [WRITE];

const FORMS: [string, (run: string) => string, string[]][] = [
  ["the bare command", (run) => run, ALL],
  ["a $( ) substitution", (run) => `echo $(${run})`, ALL],
  [
    "an apostrophe in double quotes",
    (run) => `echo "it's $(${run})"`,
    MERGE_AND_PUSH,
  ],
  [
    "a nested double-quoted substitution",
    (run) => `echo "$(echo ")" "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ],
  [
    "a backtick substitution in double quotes",
    (run) => `echo "$(echo ")" "it's \`${run}\`")"`,
    MERGE_AND_PUSH,
  ],
  [
    "an escaped parenthesis in a nested substitution",
    (run) => `echo "$(echo \\) "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ],
  [
    "a quoted word in a nested substitution",
    (run) => `echo "$(echo "a" "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ],
  [
    "a parameter default with an apostrophe",
    (run) => `echo "\${x:-it's} $(${run})"`,
    MERGE_AND_PUSH,
  ],
  [
    "a parameter default in double quotes",
    (run) => `echo \${x:-"it's"} $(${run})`,
    ALL,
  ],
  [
    "an unquoted heredoc",
    (run) => `cat <<EOF\nit's $(${run})\nEOF`,
    MERGE_AND_PUSH,
  ],
  [
    "a heredoc written to a file",
    (run) => `cat > f <<EOF\nit's $(${run})\nEOF`,
    MERGE_AND_PUSH,
  ],
  [
    "a quoted heredoc before a substitution",
    (run) => `cat <<'A'\nit's\nA\necho $(${run})`,
    ALL,
  ],
  [
    "a python heredoc before a substitution",
    (run) => `python3 - <<'A'\nit's\nA\necho $(${run})`,
    MERGE_AND_PUSH,
  ],
  ["a hash after a word and a quote", (run) => `echo a#'b' $(${run})`, ALL],
  [
    "a comment that holds an apostrophe",
    (run) => `echo ''# "it's" $(${run})`,
    ALL,
  ],
  [
    "an ANSI-C quote with an escaped apostrophe",
    (run) => `echo $'a\\'b' $(${run})`,
    MERGE_AND_PUSH,
  ],
  [
    "a single quote inside double quotes",
    (run) => `echo "$'" $(${run}) "'"`,
    ALL,
  ],
  [
    "an ANSI-C quote opened in double quotes",
    (run) => `echo "a $'b" $(${run})`,
    ALL,
  ],
  [
    "an arithmetic expansion before a substitution",
    (run) => `echo $((1#2)) ' ' $(${run})`,
    ALL,
  ],
  [
    "a line continuation before a substitution",
    (run) => `echo a\\\n'x' $(${run})`,
    ALL,
  ],
  ["bash -c with the command", (run) => `bash -c '${run}'`, MERGE_AND_PUSH],
  [
    "bash -c with a substitution",
    (run) => `bash -c 'echo $(${run})'`,
    MERGE_AND_PUSH,
  ],
  ["eval with a substitution", (run) => `eval '$(${run})'`, MERGE_AND_PUSH],
  [
    "node running the harness script",
    (run) => `node skills/bin/harness.mjs ${run}`,
    WRITE_ONLY,
  ],
  [
    "node in a folder, reached by cd",
    (run) => `cd tools && node ../skills/bin/harness.mjs ${run}`,
    WRITE_ONLY,
  ],
  [
    "node at a full path",
    (run) => `/usr/bin/node skills/bin/harness.mjs ${run}`,
    WRITE_ONLY,
  ],
];

const verdictOf = async (command: string): Promise<string> =>
  (await evaluate({ tool_name: "Bash", tool_input: { command } }, writer))
    .action;

const ROWS = FORMS.flatMap(([form, wrap, commands]) =>
  commands.map((command) => ({
    form,
    command,
    direct: wrap(command),
    heavy: wrap(`${LAUNCH} ${command}`),
  })),
);

describe("a heavy run is refused wherever its direct call is refused", () => {
  it.each(ROWS)(
    "the direct call of `$command` in $form is refused",
    async ({ direct }) => {
      expect(await verdictOf(direct)).toBe("block");
    },
  );

  it.each(ROWS)(
    "refuses a heavy run of `$command` in $form",
    async ({ heavy }) => {
      expect(await verdictOf(heavy)).not.toBe("allow");
    },
  );
});
