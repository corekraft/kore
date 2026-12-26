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

type Form = {
  label: string;
  direct: (run: string) => string;
  heavy: (run: string) => string;
  commands: string[];
};

const inShell = (
  label: string,
  wrap: (run: string) => string,
  commands: string[],
): Form => ({
  label,
  direct: wrap,
  heavy: (run) => wrap(`${LAUNCH} ${run}`),
  commands,
});

const launched = (
  label: string,
  launcher: string,
  direct: (run: string) => string,
): Form => ({
  label,
  direct,
  heavy: (run) => `${launcher} harness heavy-run -- ${run}`,
  commands: ALL,
});

const joined = (label: string, heavy: (run: string) => string): Form => ({
  label,
  direct: (run) => run,
  heavy,
  commands: ALL,
});

const FORMS: Form[] = [
  inShell("the bare command", (run) => run, ALL),
  inShell("an assignment in front", (run) => `GIT_DIR=/x ${run}`, ALL),
  inShell("a $( ) substitution", (run) => `echo $(${run})`, ALL),
  inShell(
    "an apostrophe in double quotes",
    (run) => `echo "it's $(${run})"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a nested double-quoted substitution",
    (run) => `echo "$(echo ")" "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a backtick substitution in double quotes",
    (run) => `echo "$(echo ")" "it's \`${run}\`")"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "an escaped parenthesis in a nested substitution",
    (run) => `echo "$(echo \\) "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a quoted word in a nested substitution",
    (run) => `echo "$(echo "a" "it's $(${run})")"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a parameter default with an apostrophe",
    (run) => `echo "\${x:-it's} $(${run})"`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a parameter default in double quotes",
    (run) => `echo \${x:-"it's"} $(${run})`,
    ALL,
  ),
  inShell(
    "an unquoted heredoc",
    (run) => `cat <<EOF\nit's $(${run})\nEOF`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a heredoc written to a file",
    (run) => `cat > f <<EOF\nit's $(${run})\nEOF`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a quoted heredoc before a substitution",
    (run) => `cat <<'A'\nit's\nA\necho $(${run})`,
    ALL,
  ),
  inShell(
    "a python heredoc before a substitution",
    (run) => `python3 - <<'A'\nit's\nA\necho $(${run})`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a hash after a word and a quote",
    (run) => `echo a#'b' $(${run})`,
    ALL,
  ),
  inShell(
    "a comment that holds an apostrophe",
    (run) => `echo ''# "it's" $(${run})`,
    ALL,
  ),
  inShell(
    "an ANSI-C quote with an escaped apostrophe",
    (run) => `echo $'a\\'b' $(${run})`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "a single quote inside double quotes",
    (run) => `echo "$'" $(${run}) "'"`,
    ALL,
  ),
  inShell(
    "an ANSI-C quote opened in double quotes",
    (run) => `echo "a $'b" $(${run})`,
    ALL,
  ),
  inShell(
    "an arithmetic expansion before a substitution",
    (run) => `echo $((1#2)) ' ' $(${run})`,
    ALL,
  ),
  inShell(
    "a line continuation before a substitution",
    (run) => `echo a\\\n'x' $(${run})`,
    ALL,
  ),
  inShell(
    "bash -c with the command",
    (run) => `bash -c '${run}'`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "bash -c with a substitution",
    (run) => `bash -c 'echo $(${run})'`,
    MERGE_AND_PUSH,
  ),
  inShell(
    "eval with a substitution",
    (run) => `eval '$(${run})'`,
    MERGE_AND_PUSH,
  ),
  launched(
    "node running the harness script",
    "node skills/bin/harness.mjs",
    (run) => run,
  ),
  launched(
    "node in a folder, reached by cd",
    "cd tools && node ../skills/bin/harness.mjs",
    (run) => `cd tools && ${run}`,
  ),
  launched(
    "node at a full path",
    "/usr/bin/node skills/bin/harness.mjs",
    (run) => run,
  ),
  joined(
    "a line join inside the word heavy-run",
    (run) => `harness harness heavy\\\n-run -- ${run}`,
  ),
  joined(
    "a line join before heavy-run",
    (run) => `harness harness \\\nheavy-run -- ${run}`,
  ),
  joined(
    "a line join between -- and the command",
    (run) => `harness harness heavy-run -- \\\n${run}`,
  ),
];

const verdictOf = async (command: string): Promise<string> =>
  (await evaluate({ tool_name: "Bash", tool_input: { command } }, writer))
    .action;

const ROWS = FORMS.flatMap(({ label, direct, heavy, commands }) =>
  commands.map((command) => ({
    form: label,
    command,
    direct: direct(command),
    heavy: heavy(command),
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
      expect(await verdictOf(heavy)).toBe("block");
    },
  );
});
