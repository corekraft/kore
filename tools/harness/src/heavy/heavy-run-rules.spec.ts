import { beforeEach, describe, expect, it, vi } from "vitest";
import { commandAt } from "./command-word.js";
import {
  heavyRunTail,
  joinWords,
  launchAt,
  openExpansionRefusal,
  formRefusal,
  wrapperRefusal,
} from "./heavy-run-rules.js";

vi.mock("./command-word.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./command-word.js")>()),
  commandAt: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(commandAt).mockReturnValue(0);
});

const LAUNCH = ["harness", "harness", "heavy-run"];

describe("launchAt and wrapperRefusal start at the word commandAt finds", () => {
  it("starts the launch at the word commandAt finds, after assignments and keywords", () => {
    vi.mocked(commandAt).mockReturnValueOnce(2);

    expect(launchAt(["FOO=1", "then", ...LAUNCH, "--", "ls"])).toBe(2);
  });

  it("reads no launch where commandAt finds no word", () => {
    vi.mocked(commandAt).mockReturnValueOnce(undefined);

    expect(launchAt(["X=1"])).toBeUndefined();
  });

  it("refuses the wrapper at the word commandAt finds", () => {
    vi.mocked(commandAt).mockReturnValueOnce(1);

    expect(wrapperRefusal(["p", "nohup", "x"])).toMatch(/Instead/);
  });
});

describe("heavyRunTail", () => {
  it("reads the words after the separator of a heavy run", () => {
    expect(
      heavyRunTail(["harness", "harness", "heavy-run", "--", "npm", "test"]),
    ).toEqual(["npm", "test"]);
  });

  it("finds a heavy run launched through node with the harness script", () => {
    expect(
      heavyRunTail([
        "node",
        "skills/bin/harness.mjs",
        "harness",
        "heavy-run",
        "--",
        "rm",
        "-f",
        "x",
      ]),
    ).toEqual(["rm", "-f", "x"]);
  });
});

describe("heavyRunTail reads a launch through each way the harness is started", () => {
  const launch = ["harness", "harness", "heavy-run", "--", "rm", "x"];

  it("reads a launch through the harness shell script", () => {
    expect(
      heavyRunTail([
        ".claude/hooks/harness.sh",
        "harness",
        "heavy-run",
        "--",
        "rm",
        "x",
      ]),
    ).toEqual(["rm", "x"]);
  });

  it.each(["then", "do", "else", "!"])(
    "reads a launch behind the shell keyword %s",
    (keyword) => {
      vi.mocked(commandAt).mockReturnValueOnce(1);

      expect(heavyRunTail([keyword, ...launch])).toEqual(["rm", "x"]);
    },
  );

  it("reads a launch through node at a full path", () => {
    expect(
      heavyRunTail([
        "/usr/bin/node",
        "skills/bin/harness.mjs",
        "harness",
        "heavy-run",
        "--",
        "rm",
        "x",
      ]),
    ).toEqual(["rm", "x"]);
  });
});

describe("heavyRunTail reads a launch only in command position", () => {
  it("reads no tail from a heavy run written as text after another command", () => {
    expect(
      heavyRunTail([
        "echo",
        "harness",
        "harness",
        "heavy-run",
        "--",
        "rm",
        "-f",
        "x",
      ]),
    ).toBeUndefined();
  });

  it("still reads a heavy run behind an assignment", () => {
    const tail = ["rm", "-f", "x"];
    const launch = ["harness", "harness", "heavy-run", "--", ...tail];
    vi.mocked(commandAt).mockReturnValueOnce(1);
    expect(heavyRunTail(["FOO=1", ...launch])).toEqual(tail);
  });

  it("reads no tail from a heavy run written as an argument of a program that runs nothing", () => {
    expect(
      heavyRunTail([
        "grep",
        "-n",
        "harness",
        "harness",
        "heavy-run",
        "--",
        "x",
      ]),
    ).toBeUndefined();
  });

  it("reads no tail from a heavy run without a separator", () => {
    expect(
      heavyRunTail(["harness", "harness", "heavy-run", "make"]),
    ).toBeUndefined();
  });

  it("reads no tail from a segment that is not a heavy run", () => {
    expect(
      heavyRunTail(["harness", "plan", "active", "--", "x"]),
    ).toBeUndefined();
    expect(heavyRunTail(["npm", "test"])).toBeUndefined();
  });
});

describe("formRefusal: the heavy run is the program of its own command", () => {
  const launch = ["harness", "harness", "heavy-run", "--", "rm", "x"];
  const PROGRAM =
    "Start the heavy run itself, without another program in front. " +
    "The one form is `<the heavy run command in full> -- <command>`, with redirects only after the command. " +
    "Put a text that only names this command in quotes.";

  it.each([
    ["env with a folder option", ["env", "-C", "..", ...launch]],
    ["sudo with a folder option", ["sudo", "-D", "..", ...launch]],
    ["timeout", ["timeout", "5", ...launch]],
    ["npx", ["npx", ...launch]],
    ["a program on no list", ["strace", ...launch]],
  ])("refuses a heavy run behind %s", (_, words) => {
    expect(formRefusal(words)).toBe(PROGRAM);
  });

  it("refuses a node option between node and the harness script", () => {
    expect(
      formRefusal([
        "node",
        "--no-warnings",
        "skills/bin/harness.mjs",
        "harness",
        "heavy-run",
        "--",
        "rm",
        "x",
      ]),
    ).toBe(PROGRAM);
  });

  it("allows an assignment or a shell keyword before the heavy run", () => {
    vi.mocked(commandAt).mockReturnValue(1);
    expect(formRefusal(["FOO=1", ...launch])).toBeUndefined();
    expect(formRefusal(["then", ...launch])).toBeUndefined();
  });
});

describe("wrapperRefusal", () => {
  it.each([
    ["bash", ["bash", "-c", "rm -f x"]],
    ["sh", ["sh", "-c", "rm -f x"]],
    ["env", ["env", "-i", "rm", "-f", "x"]],
    ["timeout", ["timeout", "5", "rm", "-f", "x"]],
    ["xargs", ["xargs", "rm"]],
    ["eval", ["eval", "rm -f x"]],
    ["flock", ["flock", "-w", "1", "/tmp/l", "true"]],
    ["mise exec", ["mise", "exec", "--", "rm", "-f", "x"]],
    [
      "mise exec after a global flag",
      ["mise", "-C", "dir", "exec", "--", "rm", "x"],
    ],
    ["mise x after a global flag", ["mise", "--quiet", "x", "--", "rm", "x"]],
    ["npx", ["npx", "rm", "-f", "x"]],
    ["bunx", ["bunx", "rm", "x"]],
    ["npm exec", ["npm", "exec", "--", "rm", "-f", "x"]],
    ["npm x after a flag", ["npm", "--silent", "x", "--", "rm", "x"]],
    ["pnpm dlx", ["pnpm", "dlx", "rm", "x"]],
    ["yarn dlx", ["yarn", "dlx", "rm", "x"]],
    [
      "npm exec after a flag with a value",
      ["npm", "--prefix", "tools/kore", "exec", "--", "rm", "x"],
    ],
    ["pnpm dlx after a flag with a value", ["pnpm", "-C", "dir", "dlx", "x"]],
    ["yarn dlx after a flag with a value", ["yarn", "--cwd", "d", "dlx", "x"]],
  ])(
    "refuses %s, which runs another program the check cannot see",
    (_, argv) => {
      expect(wrapperRefusal(argv)).toMatch(/Instead, run the program itself/);
    },
  );

  it("refuses a program run behind an assignment", () => {
    vi.mocked(commandAt).mockReturnValueOnce(1);
    expect(wrapperRefusal(["FOO=1", "bash", "-c", "rm -f x"])).toMatch(
      /Instead, run the program itself/,
    );

    vi.mocked(commandAt).mockReturnValueOnce(1);
    expect(wrapperRefusal(["FOO=1", "npx", "rm", "x"])).toMatch(
      /Instead, run the program itself/,
    );
  });

  it("refuses a find that deletes, runs a command or writes a file", () => {
    expect(wrapperRefusal(["find", ".", "-delete"])).toMatch(/Instead/);
    expect(wrapperRefusal(["find", ".", "-exec", "rm", "{}", ";"])).toMatch(
      /Instead/,
    );
    expect(wrapperRefusal(["find", ".", "-fls", "out"])).toMatch(/Instead/);
    expect(wrapperRefusal(["find", ".", "-fprint0", "out"])).toMatch(/Instead/);
  });

  it("names the matched find flag, so the writer knows what was refused", () => {
    expect(wrapperRefusal(["find", ".", "-delete"])).toMatch(/-delete/);
    expect(wrapperRefusal(["find", ".", "-fprint", "out"])).toMatch(/-fprint/);
  });

  it("tells the writer to redirect the output of a find that writes a file", () => {
    expect(wrapperRefusal(["find", ".", "-fls", "out"])).toMatch(
      /redirect find's output to a file in the worktree/,
    );
  });

  it("allows a program that runs no other program", () => {
    expect(wrapperRefusal(["npm", "test"])).toBeUndefined();
    expect(wrapperRefusal(["npm", "run", "test"])).toBeUndefined();
    expect(wrapperRefusal(["yarn", "test"])).toBeUndefined();
    expect(
      wrapperRefusal(["mise", "run", "test-related", "x.spec.ts"]),
    ).toBeUndefined();
    expect(wrapperRefusal(["find", ".", "-name", "*.ts"])).toBeUndefined();
  });
});

describe("joinWords", () => {
  it("writes a plain word bare, as the writer would type it", () => {
    expect(joinWords(["mise", "run", "test-related", "x.spec.ts"])).toBe(
      "mise run test-related x.spec.ts",
    );
  });

  it("quotes a word with a space, a glob or a tilde, so it reads as one word", () => {
    expect(joinWords(["echo", "a b", "it's", "*.ts", "~/x"])).toBe(
      "echo 'a b' 'it'\\''s' '*.ts' '~/x'",
    );
  });
});

describe("openExpansionRefusal", () => {
  it("refuses a word an unquoted expansion character opens", () => {
    expect(openExpansionRefusal(["rm", "*.ts"], [false, true])).toMatch(
      /`\*\.ts` has a shell expansion/,
    );
  });

  it("allows a quoted literal, which the shell does not expand", () => {
    expect(
      openExpansionRefusal(["grep", "*.ts"], [false, false]),
    ).toBeUndefined();
  });
});
