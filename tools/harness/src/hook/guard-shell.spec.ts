import { basename } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commandOf,
  execGlobQualifier,
  firstPositional,
  hasFlag,
  isKore,
  rawSegments,
  rawWords,
  scriptOf,
  shellText,
  splitSegments,
} from "./guard-shell.js";

vi.mock("node:path", () => ({ basename: vi.fn() }));

beforeEach(() => {
  vi.mocked(basename).mockImplementation(
    (path: string) => path.split("/").pop() ?? "",
  );
});

describe("splitSegments", () => {
  it("splits a command at ;, &&, || and | into segments of words", () => {
    expect(splitSegments("ls -la && echo hi; pwd | wc")).toEqual([
      ["ls", "-la"],
      ["echo", "hi"],
      ["pwd"],
      ["wc"],
    ]);
  });

  it("keeps quoted operators and spaces inside one word", () => {
    expect(splitSegments(`echo "a b" 'c;d'`)).toEqual([["echo", "a b", "c;d"]]);
  });

  it("honours a backslash escape outside quotes", () => {
    expect(splitSegments("echo a\\ b")).toEqual([["echo", "a b"]]);
  });

  it("starts a redirect glued to a word as its own word", () => {
    expect(splitSegments("echo x>file")).toEqual([["echo", "x", ">file"]]);
  });

  it("drops empty segments, so a lone separator yields nothing", () => {
    expect(splitSegments(" ; ")).toEqual([]);
  });

  it("separates chained commands at && and |, and keeps a quoted && inside one word", () => {
    expect(splitSegments("a && b; c | d")).toEqual([
      ["a"],
      ["b"],
      ["c"],
      ["d"],
    ]);
    expect(splitSegments('echo "a && b"')).toEqual([["echo", "a && b"]]);
  });
});

describe("commandOf", () => {
  it("skips env assignments and wrappers, then names the command by its basename", () => {
    expect(commandOf(["FOO=1", "sudo", "/usr/bin/git", "status"])).toEqual({
      name: "git",
      args: ["status"],
    });
  });

  it("names nothing when only wrappers and assignments are present", () => {
    expect(commandOf([])).toEqual({ name: "", args: [] });
    expect(commandOf(["env", "A=1"])).toEqual({ name: "", args: [] });
  });
});

describe("isKore, hasFlag and firstPositional", () => {
  it("recognises kore, npm run kore and node running the kore cli", () => {
    expect(isKore("kore", [])).toBe(true);
    expect(isKore("npm", ["run", "kore"])).toBe(true);
    expect(isKore("node", ["tools/kore/dist/cli/cli.js"])).toBe(true);
    expect(isKore("ls", ["-la"])).toBe(false);
  });

  it("finds a flag alone or with a value, and never a flag that only shares its prefix", () => {
    expect(hasFlag(["--force"], "--force")).toBe(true);
    expect(hasFlag(["--out=x"], "--out")).toBe(true);
    expect(hasFlag(["--outer"], "--out")).toBe(false);
  });

  it("returns the first argument that is not a flag, or none", () => {
    expect(firstPositional(["-x", "file", "b"])).toBe("file");
    expect(firstPositional(["-x"])).toBeUndefined();
  });
});

describe("shellText", () => {
  it("cuts a command at the line that opens its first heredoc", () => {
    expect(shellText("cat <<EOF\nbody rm -rf /\nEOF")).toBe("cat <<EOF");
  });

  it("returns a command without a heredoc unchanged", () => {
    expect(shellText("ls -la")).toBe("ls -la");
    expect(shellText("cat <<EOF")).toBe("cat <<EOF");
  });

  it("cuts a command at a newline that is not a line join", () => {
    expect(shellText("cat <<EOF \\\n&& gh pr merge 1\nbody\nEOF")).toBe(
      "cat <<EOF \\\n&& gh pr merge 1",
    );
  });

  it("keeps the heredoc line whole when its body ends a line with a backslash", () => {
    expect(shellText("cat <<EOF\nbody \\\nrm -rf /\nEOF")).toBe("cat <<EOF");
  });
});

describe("rawWords", () => {
  it("notes an unquoted glob and an unquoted leading =, but not a quoted glob", () => {
    expect(rawWords("echo *.ts 'a*' =x")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "*.ts", glob: true, equals: false },
      { text: "a*", glob: false, equals: false },
      { text: "=x", glob: false, equals: true },
    ]);
  });

  it("keeps a special parameter such as $? as one word", () => {
    expect(rawWords("echo $?")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "$?", glob: false, equals: false },
    ]);
  });

  it("keeps a glob inside an ANSI-C $'...' word quoted, past an escaped apostrophe", () => {
    expect(rawWords("echo $'it\\'s *.lock'")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "it's *.lock", glob: false, equals: false },
    ]);
  });

  it("still notes a glob that follows an ANSI-C $'...' word outside its quotes", () => {
    expect(rawWords("echo $'done' *.lock")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "done", glob: false, equals: false },
      { text: "*.lock", glob: true, equals: false },
    ]);
  });
});

describe("rawSegments", () => {
  it("groups raw words by the segment they belong to", () => {
    const texts = rawSegments("a | b; c").map((segment) =>
      segment.map((word) => word.text),
    );
    expect(texts).toEqual([["a"], ["b"], ["c"]]);
  });
});

describe("shell escapes and edge cases", () => {
  it("keeps an escaped quote inside double quotes, and an escaped glob outside them as text", () => {
    expect(splitSegments('echo "a\\"b"')).toEqual([["echo", 'a"b']]);
    expect(rawWords('"a\\"b"')).toEqual([
      { text: 'a"b', glob: false, equals: false },
    ]);
    expect(rawWords("a\\*")).toEqual([
      { text: "a*", glob: false, equals: false },
    ]);
  });

  it("reads a trailing backslash as nothing, and a lone = followed by a space as plain text", () => {
    expect(rawWords("a\\")).toEqual([
      { text: "a", glob: false, equals: false },
    ]);
    expect(rawWords("a = b")).toEqual([
      { text: "a", glob: false, equals: false },
      { text: "=", glob: false, equals: false },
      { text: "b", glob: false, equals: false },
    ]);
  });

  it("finds no qualifier at the very start of a command", () => {
    expect(execGlobQualifier("(e:x)")).toBeUndefined();
  });
});

describe("execGlobQualifier", () => {
  it("finds a glob qualifier that evaluates a string, e:'...':", () => {
    expect(execGlobQualifier("ls *(e:'rm -rf /':)")).toBe("*(e:'rm -rf /':)");
  });

  it("finds a glob qualifier that calls a function, +name", () => {
    expect(execGlobQualifier("ls *(+func)")).toBe("*(+func)");
  });

  it("ignores a substitution, and a qualifier inside quotes", () => {
    expect(execGlobQualifier("echo $(whoami)")).toBeUndefined();
    expect(execGlobQualifier("echo 'x(e:1)'")).toBeUndefined();
  });

  it("finds a glob qualifier whose parenthesis follows a line join", () => {
    expect(execGlobQualifier("ls *\\\n(e:'rm -rf /':)")).toBe(
      "*(e:'rm -rf /':)",
    );
  });
});

describe("a line that continues on the next line", () => {
  it("judges a continued line as the same command on one line", () => {
    expect(splitSegments("git \\\npush origin main")).toEqual(
      splitSegments("git push origin main"),
    );
  });

  it("joins a word that is broken inside it, as the shell does", () => {
    expect(splitSegments("git pu\\\nsh origin main")).toEqual([
      ["git", "push", "origin", "main"],
    ]);
  });

  it("judges gh pr merge broken between its words and inside a word", () => {
    expect(splitSegments("gh pr \\\nmerge 1 --squash")).toEqual([
      ["gh", "pr", "merge", "1", "--squash"],
    ]);
    expect(splitSegments("gh pr me\\\nrge 1 --squash")).toEqual([
      ["gh", "pr", "merge", "1", "--squash"],
    ]);
  });

  it("judges a harness judge command broken between its words and inside a word", () => {
    expect(
      splitSegments("node skills/bin/harness.mjs judge \\\nmerge 1"),
    ).toEqual([["node", "skills/bin/harness.mjs", "judge", "merge", "1"]]);
    expect(
      splitSegments("node skills/bin/harness.mjs jud\\\nge approve 1"),
    ).toEqual([["node", "skills/bin/harness.mjs", "judge", "approve", "1"]]);
  });

  it("joins a break inside double quotes, and reads a glob broken across lines as a glob", () => {
    expect(splitSegments('git "pu\\\nsh" origin main')).toEqual([
      ["git", "push", "origin", "main"],
    ]);
    expect(rawWords('"pu\\\nsh"')).toEqual([
      { text: "push", glob: false, equals: false },
    ]);
    expect(rawWords("ls *\\\n.ts")).toEqual([
      { text: "ls", glob: false, equals: false },
      { text: "*.ts", glob: true, equals: false },
    ]);
  });

  it("keeps the backslash and the newline inside single quotes", () => {
    expect(splitSegments("echo 'a\\\nb'")).toEqual([["echo", "a\\\nb"]]);
    expect(rawWords("echo 'a\\\nb'")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "a\\\nb", glob: false, equals: false },
    ]);
  });

  it("keeps the backslash and the newline inside an ANSI-C $'...' word", () => {
    expect(rawWords("echo $'a\\\nb'")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "a\\\nb", glob: false, equals: false },
    ]);
  });
});

describe("a line that continues: commands and redirects", () => {
  it("judges a break right after a word as the word ending at the separator", () => {
    expect(splitSegments("git push\\\n; rm x")).toEqual([
      ["git", "push"],
      ["rm", "x"],
    ]);
  });

  it("judges a normal long read command over two lines as one command", () => {
    expect(
      splitSegments("git log --oneline \\\n  --max-count=5 -- docs/index.md"),
    ).toEqual([
      ["git", "log", "--oneline", "--max-count=5", "--", "docs/index.md"],
    ]);
  });

  it("judges a redirect that a break splits from its target as the one-line redirect", () => {
    expect(splitSegments("echo x\\\n>file")).toEqual(
      splitSegments("echo x>file"),
    );
    expect(splitSegments("echo 2>\\\n&1 | cat")).toEqual(
      splitSegments("echo 2>&1 | cat"),
    );
  });
});

describe("scriptOf", () => {
  it("returns the script a shell runs with -c, including a combined flag such as -lc", () => {
    expect(scriptOf(["bash", "-lc", "rm -rf x"])).toBe("rm -rf x");
    expect(scriptOf(["sh", "-c"])).toBeUndefined();
  });

  it("returns the joined line that eval runs, and nothing for another command", () => {
    expect(scriptOf(["eval", "a", "b"])).toBe("a b");
    expect(scriptOf(["git", "status"])).toBeUndefined();
  });
});
