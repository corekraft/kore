import { basename } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commandOf,
  firstPositional,
  hasFlag,
  isKore,
  scriptOf,
  splitOpenSegments,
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
});

describe("shell escapes and edge cases", () => {
  it("keeps an escaped quote inside double quotes as one word", () => {
    expect(splitSegments('echo "a\\"b"')).toEqual([["echo", 'a"b']]);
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

describe("splitOpenSegments marks the words an unquoted expansion character opens", () => {
  const openOf = (command: string) => splitOpenSegments(command)[0]?.open;

  it("opens a word with an unquoted star, question mark, bracket or dollar", () => {
    expect(openOf("rm *.ts")).toEqual([false, true]);
    expect(openOf("rm a?b")).toEqual([false, true]);
    expect(openOf("rm [x]")).toEqual([false, true]);
    expect(openOf("rm $X")).toEqual([false, true]);
  });

  it("opens a word with a double-quoted dollar or backtick, which still expands", () => {
    expect(openOf('echo "$HOME"')).toEqual([false, true]);
    expect(openOf("echo `date`")).toEqual([false, true]);
  });

  it("opens a tilde at the start of a word, or after the name of an assignment", () => {
    expect(openOf("rm ~/x")).toEqual([false, true]);
    expect(openOf("cp x of=~/out")).toEqual([false, false, true]);
    expect(openOf("run PATH=a:~/bin")).toEqual([false, true]);
  });

  it("keeps a tilde closed when it follows a word that is not an assignment", () => {
    expect(openOf("echo a~b")).toEqual([false, false]);
    expect(openOf("echo x:~")).toEqual([false, false]);
  });

  it("keeps a single-quoted or escaped expansion character closed", () => {
    expect(openOf("grep 'a.*b' f")).toEqual([false, false, false]);
    expect(openOf("echo '$HOME'")).toEqual([false, false]);
    expect(openOf('grep "a*b" f')).toEqual([false, false, false]);
    expect(openOf("echo \\*")).toEqual([false, false]);
  });

  it("keeps the words the splitter returns the same as before", () => {
    expect(splitOpenSegments("cd x && rm *.ts").map((s) => s.words)).toEqual([
      ["cd", "x"],
      ["rm", "*.ts"],
    ]);
  });
});
