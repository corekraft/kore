import { describe, expect, it } from "vitest";
import {
  pathsIn,
  withoutAssignments,
  withoutRegexTests,
} from "./guard-role-reach.js";

const DIR = "/repo/tools/kore";
const HOME = "/home/agent";
const JAVA = `${HOME}/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS`;

describe("withoutRegexTests: only the exact shapes of the logged scripts are cut", () => {
  it("cuts a match call that takes one regex literal", () => {
    expect(withoutRegexTests("b.match(/^(a|b):.*$/gm)||[]")).toBe("b ||[]");
    expect(withoutRegexTests("b.match(/```mermaid\\n([\\s\\S]*?)```/)")).toBe(
      "b ",
    );
  });

  it("cuts an arrow function that only tests its own argument with a regex literal", () => {
    expect(withoutRegexTests("f(k=>/check|type/.test(k))")).toBe("f( )");
    expect(withoutRegexTests("f(([k])=>/barrel|test/.test(k))")).toBe("f( )");
    expect(withoutRegexTests("a.some((arg) => /serviceX/.test(arg));")).toBe(
      "a.some( );",
    );
    expect(
      withoutRegexTests("f(x=>/workflows|environments\\/vps/.test(x))"),
    ).toBe("f( )");
  });

  it("keeps a shape that sits inside a quoted string or a template literal", () => {
    for (const text of [
      'f(".match(/etc/)"[7:12])',
      "f('.match(/etc/)'.slice(7))",
      'f("k=>/etc/.test(k))".slice(3,8))',
      "f(`.match(/etc/)`)",
      'f("a \\" .match(/etc/)")',
    ]) {
      expect(withoutRegexTests(text)).toBe(text);
    }
  });

  it("cuts a shape that follows a closed string", () => {
    expect(withoutRegexTests('f("a", b.match(/etc/))')).toBe('f("a", b )');
    expect(withoutRegexTests("f('a'); k=>/x/.test(k))")).toBe("f('a');  )");
  });

  it("keeps a path after an arrow that is not such a test", () => {
    for (const text of [
      "echo a=>/etc/,b",
      "(echo a=>/etc/)",
      "echo a=>/etc/",
      "f(k=>/etc/.test(other))",
      "f(k=>/etc/.test(k)",
      "f(k=>/etc/.test(k).x)",
      "f(k=>/etc/.exec(k))",
      "f(k=>/etc/)",
      "f(k=>/etc/ .test(k))",
    ]) {
      expect(withoutRegexTests(text)).toBe(text);
    }
  });

  it("keeps a path in parentheses, braces, after an operator or in another call", () => {
    for (const text of [
      "rm -rf (/etc/)",
      "{/etc/}",
      "rm -rf !/etc/",
      "cp job --target-directory=/etc/ x",
      "dd of=/etc/ if=a",
      "x=/etc/",
      "f(a,/etc/)",
      ";/etc/;",
      's.replace(/^\\s*\\/\\/.*$/gm,"")',
      "b.search(/etc/)",
      "b.match(/etc/ + 1)",
      "b.match(/etc/x",
    ]) {
      expect(withoutRegexTests(text)).toBe(text);
    }
  });
});

describe("pathsIn: a script names a path in its strings, and a slash alone is a path", () => {
  it("drops a regex literal of the logged shapes", () => {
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
    expect(pathsIn('f(`.split("/")`[8])', DIR, true)).toEqual(["/"]);
    expect(pathsIn('f(".match(/etc/)"[7:12])', DIR, true)).toEqual(["/etc/"]);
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

  it("keeps a path that an arrow function names beside its test", () => {
    expect(pathsIn("echo a=>/etc/,b", DIR, true)).toEqual(["/etc/"]);
    expect(pathsIn("(echo a=>/etc/)", DIR, true)).toEqual(["/etc/"]);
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
