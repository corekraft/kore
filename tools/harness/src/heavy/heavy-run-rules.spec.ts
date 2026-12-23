import { describe, expect, it } from "vitest";
import {
  expansionRefusal,
  heavyRunTail,
  joinWords,
  lockFolderOf,
  openExpansionRefusal,
  wrapperRefusal,
} from "./heavy-run-rules.js";

describe("heavyRunTail", () => {
  it("reads the words after the separator of a heavy run", () => {
    expect(
      heavyRunTail(["harness", "harness", "heavy-run", "--", "npm", "test"]),
    ).toEqual(["npm", "test"]);
  });

  it("finds a heavy run launched through node or behind an env wrapper", () => {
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
    expect(
      heavyRunTail([
        "env",
        "-i",
        "harness",
        "harness",
        "heavy-run",
        "--",
        "make",
      ]),
    ).toEqual(["make"]);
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

  it("still reads a heavy run behind an assignment, a timeout, sudo or a flag", () => {
    const tail = ["rm", "-f", "x"];
    const launch = ["harness", "harness", "heavy-run", "--", ...tail];
    expect(heavyRunTail(["FOO=1", ...launch])).toEqual(tail);
    expect(heavyRunTail(["timeout", "5", ...launch])).toEqual(tail);
    expect(heavyRunTail(["sudo", "-u", "root", ...launch])).toEqual(tail);
    expect(heavyRunTail(["env", "-i", ...launch])).toEqual(tail);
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
  ])(
    "refuses %s, which runs another program the check cannot see",
    (_, argv) => {
      expect(wrapperRefusal(argv)).toMatch(/Instead, run the program itself/);
    },
  );

  it("refuses a find that deletes or runs a command", () => {
    expect(wrapperRefusal(["find", ".", "-delete"])).toMatch(/Instead/);
    expect(wrapperRefusal(["find", ".", "-exec", "rm", "{}", ";"])).toMatch(
      /Instead/,
    );
  });

  it("allows a program that runs no other program", () => {
    expect(wrapperRefusal(["npm", "test"])).toBeUndefined();
    expect(
      wrapperRefusal(["mise", "run", "test-related", "x.spec.ts"]),
    ).toBeUndefined();
    expect(wrapperRefusal(["find", ".", "-name", "*.ts"])).toBeUndefined();
  });
});

describe("expansionRefusal", () => {
  it("refuses a word the shell would expand, since the check cannot see its value", () => {
    expect(expansionRefusal(["rm", "$TARGET"])).toMatch(/shell expansion/);
    expect(expansionRefusal(["rm", "`pwd`/x"])).toMatch(/shell expansion/);
  });

  it.each([
    ["a glob", "*.ts"],
    ["a single-character glob", "x?.ts"],
    ["a bracket glob", "[ab].ts"],
    ["a brace list", "{a,b}"],
    ["a leading tilde", "~/x"],
    ["a tilde after an assignment", "of=~/x"],
  ])("refuses a word that the shell expands by %s", (_, word) => {
    expect(expansionRefusal(["rm", word])).toMatch(/shell expansion/);
  });

  it("allows words with no expansion", () => {
    expect(expansionRefusal(["rm", "-f", "x"])).toBeUndefined();
  });
});

describe("lockFolderOf", () => {
  it("puts the lanes folder under the home folder, where the heavy lock lives", () => {
    expect(lockFolderOf("/home/agent")).toBe("/home/agent/lanes");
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
