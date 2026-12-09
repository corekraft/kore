import { describe, expect, it } from "vitest";
import {
  pathsIn,
  withoutAssignments,
  withoutRegexLiterals,
} from "./guard-role-reach.js";

const DIR = "/repo/tools/kore";
const HOME = "/home/agent";
const JAVA = `${HOME}/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS`;

describe("withoutRegexLiterals: a regex literal is cut only where a regex call or an arrow function takes it", () => {
  it("cuts a literal that a regex method takes", () => {
    expect(withoutRegexLiterals("b.match(/^(a|b):.*$/gm)||[]")).toBe(
      "b.match( )||[]",
    );
    expect(withoutRegexLiterals('s.replace(/^\\s*\\/\\/.*$/gm,"")')).toBe(
      's.replace( ,"")',
    );
    expect(
      withoutRegexLiterals("b.match(/```mermaid\\n([\\s\\S]*?)```/)"),
    ).toBe("b.match( )");
  });

  it("cuts a literal that an arrow function tests", () => {
    expect(withoutRegexLiterals("f(k=>/check|type/.test(k))")).toBe(
      "f(k=> .test(k))",
    );
    expect(withoutRegexLiterals("f(([k])=> /x\\/y/.test(k))")).toBe(
      "f(([k])=>  .test(k))",
    );
  });

  it("keeps a path in parentheses, braces or after an operator", () => {
    for (const text of [
      "rm -rf (/etc/)",
      "{/etc/}",
      "rm -rf !/etc/",
      "cp job --target-directory=/etc/ x",
      "dd of=/etc/ if=a",
      "x=/etc/",
      "f(a,/etc/)",
      ";/etc/;",
    ]) {
      expect(withoutRegexLiterals(text)).toBe(text);
    }
  });

  it("keeps a literal that sits inside a string", () => {
    for (const text of [
      'cp.execSync("a.match(/etc/)")',
      "x('k=>/etc/.test(k)')",
      "`b.replace(/etc/,1)`",
    ]) {
      expect(withoutRegexLiterals(text)).toBe(text);
    }
  });

  it("keeps a literal that the call does not close", () => {
    expect(withoutRegexLiterals("b.match(/etc/x")).toBe("b.match(/etc/x");
    expect(withoutRegexLiterals("b.match(/etc/ + 1)")).toBe(
      "b.match(/etc/ + 1)",
    );
  });
});

describe("pathsIn: a script names a path in its strings, and a slash alone is a path", () => {
  it("drops a regex literal that a regex call takes", () => {
    expect(pathsIn('.replace(/^\\s*\\/\\/.*$/gm,"")', DIR, true)).toEqual([]);
    expect(pathsIn("filter(([k])=>/barrel|test/.test(k))", DIR, true)).toEqual(
      [],
    );
    expect(
      pathsIn("filter(x=>/workflows|environments\\/vps/.test(x))", DIR, true),
    ).toEqual([]);
    expect(
      pathsIn("b.match(/```mermaid\\n([\\s\\S]*?)```/)", DIR, true),
    ).toEqual([]);
  });

  it("drops the call split with a slash, and keeps every other slash", () => {
    expect(pathsIn('p.split("/").pop()', DIR, true)).toEqual([]);
    expect(pathsIn("p.split('/').pop()", DIR, true)).toEqual([]);
    expect(pathsIn('fs.rmSync("/")', DIR, true)).toEqual(["/"]);
    expect(pathsIn('fs.rmSync("/*")', DIR, true)).toEqual(["/"]);
    expect(pathsIn('fs.rmSync("/" + "Users/jun")', DIR, true)).toEqual(["/"]);
    expect(pathsIn('os.system("rm -rf /")', DIR, true)).toEqual(["/"]);
  });

  it("keeps a one-component absolute path in a string of a script", () => {
    expect(pathsIn('rmSync("/Users")', DIR, true)).toEqual(["/Users"]);
    expect(pathsIn('S+"/by-label.json"', DIR, true)).toEqual([
      "/by-label.json",
    ]);
  });

  it("reads an escaped slash as a slash", () => {
    expect(pathsIn('rmSync("\\/Users\\/jun\\/x")', DIR, true)).toEqual([
      "/Users/jun/x",
    ]);
  });

  it("keeps a path in parentheses or braces of a string", () => {
    expect(pathsIn('rmSync("(/etc/)")', DIR, true)).toEqual(["/etc/"]);
    expect(pathsIn('rmSync("{/etc/}")', DIR, true)).toEqual(["/etc/"]);
    expect(
      pathsIn('system("cp job --target-directory=/etc/ x")', DIR, true),
    ).toEqual(["/etc/"]);
  });

  it("keeps a path of two components or more, and a home path, in a script", () => {
    expect(pathsIn('fs.writeFileSync("/home/agent/x", "")', DIR, true)).toEqual(
      ["/home/agent/x"],
    );
    expect(pathsIn("rmSync('~/x')", DIR, true)).toEqual(["~/x"]);
    expect(pathsIn("execSync('cp a /etc/y')", DIR, true)).toEqual(["/etc/y"]);
  });

  it("keeps a slash alone in a word that is not a script", () => {
    expect(pathsIn("/etc", DIR, false)).toEqual(["/etc"]);
    expect(pathsIn("/", DIR, false)).toEqual(["/"]);
  });
});

describe("withoutAssignments: only JAVA_HOME at the mise java directory of the worktree's user names no path", () => {
  it("drops that assignment and keeps the command", () => {
    expect(
      withoutAssignments([`JAVA_HOME=${JAVA}`, "./gradlew", "test"], HOME),
    ).toEqual(["./gradlew", "test"]);
  });

  it("keeps every other assignment that names a path", () => {
    for (const word of [
      "SOPS_AGE_KEY_FILE=/Users/jun/.config/sops/age/keys.txt",
      "KUBECONFIG=/Users/jun/.kube/config",
      "NODE_OPTIONS=--require=/Users/jun/x/evil.js",
      "HOME=/Users/jun/other",
      "TMPDIR=/opt/x",
      "HOME=/usr/x",
      "PATH=/usr/bin",
      "FOO=/usr$IFS/Users/jun/x",
      "A=~/x",
      "A=../other",
      "JAVA_HOME=/home/other/.local/share/mise/installs/java/x",
      `JAVA_HOME=${HOME}/.local/share/mise/installs/java/../../../../.kube`,
      `JAVA_HOME=${HOME}/.local/share/mise/installs/java/x:/etc`,
      `JAVA_HOME=${HOME}/.local/share/mise/installs/node/x`,
      `NODE_OPTIONS=${HOME}/.local/share/mise/installs/java/x`,
    ]) {
      expect(withoutAssignments([word, "cp", "a", "b"], HOME)).toEqual([
        word,
        "cp",
        "a",
        "b",
      ]);
    }
  });

  it("drops an assignment that names no path", () => {
    expect(withoutAssignments(["CI=1", "FOO=$BAR", "make"], HOME)).toEqual([
      "make",
    ]);
  });

  it("keeps a git environment assignment", () => {
    expect(
      withoutAssignments(["GIT_DIR=../other/.git", "git", "commit"], HOME),
    ).toEqual(["GIT_DIR=../other/.git", "git", "commit"]);
  });

  it("keeps an assignment that follows the command", () => {
    expect(withoutAssignments(["env", "A=/etc/x", "cmd"], HOME)).toEqual([
      "env",
      "A=/etc/x",
      "cmd",
    ]);
  });
});
