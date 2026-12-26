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

const ALLOWED: string[] = [
  "harness harness heavy-run -- ls",
  "cd tools/harness && harness harness heavy-run -- rm -f ../x",
  "cd tools/harness && harness harness heavy-run -- cp ../x.txt y.txt",
  "cd tools/harness && harness harness heavy-run -- ls ; harness harness heavy-run -- ls",
  "git add . && harness harness heavy-run -- ls",
  "harness harness heavy-run -- ls ; grep -r x .",
  "FOO=1 harness harness heavy-run -- ls",
  "if true; then harness harness heavy-run -- ls; fi",
  "node skills/bin/harness.mjs harness heavy-run -- ls",
  "/usr/bin/node skills/bin/harness.mjs harness heavy-run -- ls",
  "bash -c 'harness harness heavy-run -- ls'",
  "eval 'harness harness heavy-run -- ls'",
  "harness harness heavy-run -- git -C tools status",
  "echo 'harness harness heavy-run'",
];

const REFUSED: string[] = [
  "cd tools/harness; harness harness heavy-run -- ls",
  "harness harness heavy-run -- ls && cd tools/harness",
  "cd tools/harness && cd . && harness harness heavy-run -- ls",
  "cd - && harness harness heavy-run -- ls",
  "cd $HOME && harness harness heavy-run -- ls",
  "cd -P tools && harness harness heavy-run -- ls",
  "pushd tools && harness harness heavy-run -- ls",
  "bash -c 'cd tools'; harness harness heavy-run -- ls",
  "eval 'cd tools' && harness harness heavy-run -- ls",
  "echo $(cd tools); harness harness heavy-run -- ls",
  "(cd tools) && harness harness heavy-run -- ls",
  'echo "a)" && (cd tools); harness harness heavy-run -- ls',
  "echo $(true)(cd tools); harness harness heavy-run -- ls",
  "{ cd tools; } && harness harness heavy-run -- ls",
  "if cd tools; then harness harness heavy-run -- ls; fi",
  "while cd tools; do harness harness heavy-run -- ls; done",
  "! cd tools && harness harness heavy-run -- ls",
  "builtin cd tools && harness harness heavy-run -- ls",
  ">/dev/null cd tools && harness harness heavy-run -- ls",
  "> /dev/null cd tools && harness harness heavy-run -- ls",
  "2>&1 cd tools && harness harness heavy-run -- ls",
  "X=1 cd tools && harness harness heavy-run -- ls",
  "command cd tools && harness harness heavy-run -- ls",
  "time cd tools && harness harness heavy-run -- ls",
  "time -p cd tools && harness harness heavy-run -- ls",
  "env -C tools harness harness heavy-run -- ls",
  "env -C.. harness harness heavy-run -- ls",
  "env -iC .. harness harness heavy-run -- ls",
  "env --chdir=.. harness harness heavy-run -- ls",
  "sudo -D .. harness harness heavy-run -- ls",
  "mise -C .. exec -- harness harness heavy-run -- ls",
  "pnpm -C .. exec harness harness heavy-run -- ls",
  "timeout 5 harness harness heavy-run -- ls",
  "systemd-run --working-directory=.. harness harness heavy-run -- ls",
  "strace harness harness heavy-run -- ls",
  "chrt 1 harness harness heavy-run -- ls",
  "uv run harness harness heavy-run -- ls",
  "case x in x) harness harness heavy-run -- ls;; esac",
  "node --no-warnings skills/bin/harness.mjs harness heavy-run -- ls",
  "source ./x.sh && harness harness heavy-run -- ls",
  "X=1 . tools && harness harness heavy-run -- ls",
  "if . tools; then harness harness heavy-run -- ls; fi",
  "while . tools; do harness harness heavy-run -- ls; done",
  "{ . tools; } && harness harness heavy-run -- ls",
  "! . tools && harness harness heavy-run -- ls",
  "builtin . tools && harness harness heavy-run -- ls",
  "command . tools && harness harness heavy-run -- ls",
  ">/dev/null . tools && harness harness heavy-run -- ls",
  "> /dev/null . tools && harness harness heavy-run -- ls",
  "bash -c '. tools' && harness harness heavy-run -- ls",
  "eval '. tools' && harness harness heavy-run -- ls",
];

const verdictOf = (command: string) =>
  evaluate({ tool_name: "Bash", tool_input: { command } }, writer);

describe("a heavy run takes one form of cd", () => {
  it.each(ALLOWED)("allows %s, a cd form the guard reads", async (command) => {
    expect((await verdictOf(command)).action).not.toBe("block");
  });

  it.each(REFUSED)("refuses %s with heavy-run-form", async (command) => {
    expect(await verdictOf(command)).toMatchObject({
      action: "block",
      rule: "heavy-run-form",
    });
  });
});

const RM = "rm -f /home/agent/zz";

const REDIRECT_OUT_OF_FORM: string[] = [
  `harness >/dev/null harness heavy-run -- ${RM}`,
  `harness harness 2>&1 heavy-run -- ${RM}`,
  `harness harness heavy-run>/dev/null -- ${RM}`,
  `>/dev/null harness harness heavy-run -- ${RM}`,
  `harness harness heavy-run >/dev/null -- ${RM}`,
];

const REDIRECT_AFTER_COMMAND: string[] = [
  "harness harness heavy-run -- ls >out.txt",
  "harness harness heavy-run -- ls 2>&1",
];

describe("a heavy run is one exact form, and a redirect stands only after its command", () => {
  it.each(REDIRECT_OUT_OF_FORM)(
    "refuses %s with heavy-run-form",
    async (command) => {
      expect(await verdictOf(command)).toMatchObject({
        action: "block",
        rule: "heavy-run-form",
      });
    },
  );

  it.each(REDIRECT_AFTER_COMMAND)("allows %s", async (command) => {
    expect((await verdictOf(command)).action).not.toBe("block");
  });
});
