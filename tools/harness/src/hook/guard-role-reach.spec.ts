import { describe, expect, it } from "vitest";
import { endsWithUrl, pathsIn, withoutSedScript } from "./guard-role-reach.js";

const DIR = "/repo/tools/kore";

describe("pathsIn: a word names a path only where a path can stand", () => {
  it("reads an absolute path and a parent climb from a word", () => {
    expect(pathsIn("/etc/hosts", DIR, false)).toEqual(["/etc/hosts"]);
    expect(pathsIn(">/etc/hosts", DIR, false)).toEqual(["/etc/hosts"]);
    expect(pathsIn("../../x", DIR, false)).toEqual(["../../x"]);
    expect(pathsIn("--out=/etc/x", DIR, false)).toEqual(["/etc/x"]);
  });
});

describe("pathsIn: a URL names no path unless it climbs or is a file URL", () => {
  it("does not read a URL as a path", () => {
    expect(
      pathsIn("repoURL=https://github.com/corekraft/kore.git", DIR, false),
    ).toEqual([]);
    expect(pathsIn("svn+ssh://host.example.test/sessions", DIR, false)).toEqual(
      [],
    );
    expect(pathsIn("l(//evil.example/x.png)", DIR, false)).toEqual([]);
  });

  it("reads a path that follows a URL after a shell operator", () => {
    expect(pathsIn("echo https://a.example;/Users/jun/x", DIR, true)).toEqual([
      "/Users/jun/x",
    ]);
    expect(pathsIn("echo https://a.example|/Users/jun/x", DIR, false)).toEqual([
      "/Users/jun/x",
    ]);
    expect(pathsIn("l(//a.example&/Users/jun/x)", DIR, false)).toEqual([
      "/Users/jun/x",
    ]);
  });

  it("reads the parent components that follow a URL", () => {
    expect(
      pathsIn("https://a.example/../../../Users/jun/x", DIR, false),
    ).toContain("//a.example/../../../Users/jun/x");
    expect(pathsIn("//a.example/../../x", DIR, false)).toContain(
      "//a.example/../../x",
    );
  });

  it("reads a double slash that no scheme or opening parenthesis comes before as a path", () => {
    expect(pathsIn("//etc.d/x", DIR, false)).toEqual(["//etc.d/x"]);
    expect(pathsIn("//usr.local/y", DIR, false)).toEqual(["//usr.local/y"]);
    expect(pathsIn('rmSync("//etc.d/x")', DIR, true)).toEqual(["//etc.d/x"]);
    expect(pathsIn("a=//etc.d/x", DIR, false)).toEqual(["//etc.d/x"]);
  });

  it("still reads a file URL, and a URL with an empty host, as a path", () => {
    expect(pathsIn("file:///etc/hosts", DIR, false)).toEqual(["///etc/hosts"]);
    expect(pathsIn("sqlite:///etc/x.db", DIR, false)).toEqual(["///etc/x.db"]);
  });

  it("does not read a closing tag as a path", () => {
    expect(pathsIn("<h1>changed</h1>\\n", DIR, false)).toEqual([]);
    expect(pathsIn("</etc/hosts", DIR, false)).toEqual(["/etc/hosts"]);
  });

  it("does not read the tail of a glob as a path", () => {
    expect(pathsIn("docs/domains/*/decisions", DIR, false)).toEqual([]);
    expect(pathsIn("/etc/*", DIR, false)).toEqual(["/etc/"]);
  });

  it("reads ${PWD} and $(pwd) as the working directory", () => {
    expect(pathsIn("${PWD}/.kore/x", DIR, false)).toEqual([`${DIR}/.kore/x`]);
    expect(pathsIn("$(pwd)/.kore/x", DIR, false)).toEqual([`${DIR}/.kore/x`]);
    expect(pathsIn("$(pwd)/../../../../tmp/x", DIR, false)).toEqual([
      `${DIR}/../../../../tmp/x`,
      `${DIR}/../../../../tmp/x`,
    ]);
  });

  it("reads a bare $PWD as it always did, as a word that names no absolute path", () => {
    expect(pathsIn("$PWD/.kore/x", DIR, false)).toEqual([]);
    expect(pathsIn("$PWD/../../tmp/x", DIR, false)).toEqual([
      "PWD/../../tmp/x",
    ]);
  });

  it("does not read $HOME or ${HOME} as the working directory", () => {
    expect(pathsIn("${HOME}/x", DIR, false)).toEqual(["/x"]);
    expect(pathsIn("$HOME/../../tmp/x", DIR, false)).toEqual([
      "HOME/../../tmp/x",
    ]);
  });
});

describe("withoutSedScript: a sed script is not a path", () => {
  it("drops the first operand and keeps the file", () => {
    expect(withoutSedScript(["-i", "7{/^$/d}", "queue-merge-full.ts"])).toEqual(
      ["-i", "queue-merge-full.ts"],
    );
  });

  it("drops each -e script and keeps the file", () => {
    expect(
      withoutSedScript([
        "-i",
        "-e",
        "/^<<<<<<< HEAD$/d",
        "-e",
        "/^=======$/d",
        "docs/index.md",
      ]),
    ).toEqual(["-i", "-e", "-e", "docs/index.md"]);
    expect(withoutSedScript(["-ne", "/x/p", "a.txt"])).toEqual([
      "-ne",
      "a.txt",
    ]);
  });

  it("keeps the words of a script that writes or runs a command, so its paths are still checked", () => {
    expect(withoutSedScript(["-n", "w /home/x/out", "a.txt"])).toEqual([
      "-n",
      "/home/x/out",
      "a.txt",
    ]);
    expect(withoutSedScript(["s/a/b/w /home/x/out", "a.txt"])).toEqual([
      "s/a/b/",
      "/home/x/out",
      "a.txt",
    ]);
    expect(withoutSedScript(["-e", "1W/home/x/out", "a.txt"])).toEqual([
      "-e",
      "1",
      "/home/x/out",
      "a.txt",
    ]);
    expect(withoutSedScript(["-i", "1e cat /home/x/in", "a.txt"])).toEqual([
      "-i",
      "1",
      "cat",
      "/home/x/in",
      "a.txt",
    ]);
  });

  it("keeps a -f script file as a path", () => {
    expect(withoutSedScript(["-f", "/etc/script.sed", "a.txt"])).toEqual([
      "-f",
      "/etc/script.sed",
      "a.txt",
    ]);
  });

  it("keeps a second operand outside the worktree and a redirect target", () => {
    expect(withoutSedScript(["-i", "s/a/b/", "/etc/hosts"])).toEqual([
      "-i",
      "/etc/hosts",
    ]);
    expect(withoutSedScript([">/etc/out", "s/a/b/"])).toEqual([">/etc/out"]);
    expect(withoutSedScript(["s/a/b/", ">", "/etc/out"])).toEqual([
      ">",
      "/etc/out",
    ]);
    expect(withoutSedScript(["s/.*://", ">", "postgres.port"])).toEqual([
      ">",
      "postgres.port",
    ]);
  });
});

describe("endsWithUrl: the last word of a segment is a URL that pathsIn drops", () => {
  it("is true for a URL with a host or a scheme-relative URL in parentheses", () => {
    expect(endsWithUrl(["touch", "https://a.example/x"])).toBe(true);
    expect(endsWithUrl(["curl", "-s", "jdbc:postgresql://db.example/x"])).toBe(
      true,
    );
    expect(endsWithUrl(["x", "l(//a.example/x.png)"])).toBe(true);
  });

  it("is false for another last word, a file URL, a URL that climbs and an empty segment", () => {
    expect(endsWithUrl(["touch", "a"])).toBe(false);
    expect(endsWithUrl(["https://a.example/x", "b"])).toBe(false);
    expect(endsWithUrl(["touch", "file:///etc/x"])).toBe(false);
    expect(endsWithUrl(["touch", "https://a.example/../x"])).toBe(false);
    expect(endsWithUrl([])).toBe(false);
  });
});
