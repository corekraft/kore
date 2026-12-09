import { describe, expect, it } from "vitest";
import { checkDeliveryBash } from "../../src/hook/index.js";

const ROOT = "/home/agent/development/corekraft/kore/.claude/worktrees/x";

const blocked = (command: string) =>
  checkDeliveryBash("writer", false, command, ROOT, ROOT);

const ROOT_PATHS: [string, string][] = [
  [
    "a python os.system rm of /",
    `python3 -c 'import os; os.system("rm -rf /")'`,
  ],
  [
    "a node execSync rm of / with a flag",
    `node -e 'cp.execSync("rm -rf / --no-preserve-root")'`,
  ],
  ["a node rmSync of /", `node -e 'fs.rmSync("/", {recursive:true})'`],
  ["a node rmSync of /*", `node -e 'fs.rmSync("/*")'`],
  ["a python rmtree of /", `python3 -c 'import shutil; shutil.rmtree("/")'`],
  ["a node readdirSync of /", `node -e 'fs.readdirSync("/")'`],
  ["a node chdir to /", `node -e 'process.chdir("/"); fs.rmSync("etc/hosts")'`],
  [
    "a node path joined from / and a relative part",
    `node -e 'fs.rmSync("/" + "Users/jun")'`,
  ],
  [
    "a python path joined from / and a relative part",
    `python3 -c 'import os; os.remove("/"+"etc/hosts")'`,
  ],
];

const NOT_REGEX: [string, string][] = [
  [
    "a path with a trailing slash in a node string",
    `node -e 'cp.execSync("cp job --target-directory=/etc/ x")'`,
  ],
  [
    "a path in parentheses in a python string",
    `python3 -c 'import os; os.system("cp a b; rm -rf (/etc/)")'`,
  ],
  ["a path in parentheses in a node string", `node -e 'fs.rmSync("(/etc/)")'`],
  ["a path in braces in a node string", `node -e 'fs.rmSync("{/etc/}")'`],
  [
    "a file heredoc body with a target directory",
    "cat <<'EOF' > out.sh\ncp job --target-directory=/etc/ x\nEOF",
  ],
  [
    "a file heredoc body with dd",
    "cat <<'EOF' > out.sh\ndd of=/etc/ if=a\nEOF",
  ],
  [
    "a file heredoc body with a negated path",
    "cat <<'EOF' > out.sh\nrm -rf !/etc/\nEOF",
  ],
];

const NOT_DATA: [string, string][] = [
  [
    "a heredoc operator in a comment",
    "cat a # <<'EOF'\ntouch /Users/jun/x\nEOF",
  ],
  [
    "a heredoc operator in a quoted word",
    `cat "<<'EOF'"\ntouch /Users/jun/x\nEOF`,
  ],
  [
    "a heredoc line that continues on the next line",
    "cat <<'EOF' \\\n| sh\ntouch /Users/jun/x\nEOF",
  ],
];

const OTHER: [string, string][] = [
  [
    "a URL with parent components",
    "touch https://a.example/../../../../../../../../Users/jun/x",
  ],
  ["an assignment of TMPDIR under /opt", "TMPDIR=/opt/x touch a"],
  ["an assignment of HOME under /usr", "HOME=/usr/x touch a"],
  [
    "an assignment cut by a variable after /usr",
    "FOO=/usr$IFS/Users/jun/x cp a b",
  ],
  [
    "the mise java directory of another user",
    "JAVA_HOME=/home/other/.local/share/mise/installs/java/x cp a b",
  ],
  [
    "the mise java directory with a parent climb",
    "JAVA_HOME=/home/agent/.local/share/mise/installs/java/../../../../.kube cp a b",
  ],
  [
    "a mise directory that is not java",
    "NODE_OPTIONS=/home/agent/.local/share/mise/installs/node/x/evil.js cp a b",
  ],
];

const SHELL_FED: [string, string][] = [
  [
    "a heredoc in a subshell that pipes to sh",
    "(true; cat <<'EOF'\ntouch /Users/jun/m1\nEOF\n) | sh",
  ],
  [
    "a heredoc in a command substitution under eval",
    "eval $(true; cat <<'EOF'\ntouch /Users/jun/m2\nEOF\n)",
  ],
  [
    "a heredoc in a group that pipes to sh",
    "{ true; cat <<'EOF'\ntouch /Users/jun/m3\nEOF\n} | sh",
  ],
  [
    "a heredoc in a process substitution that bash reads",
    "bash <(true; cat <<'EOF'\ntouch /Users/jun/m5\nEOF\n)",
  ],
  [
    "a heredoc sent to a file descriptor that a shell reads",
    "exec 3> >(sh); cat <<'EOF' >&3\ntouch /Users/jun/m4\nEOF",
  ],
  [
    "a heredoc sent to a process substitution",
    "cat <<'EOF' > >(sh)\ntouch /Users/jun/m6\nEOF",
  ],
  [
    "a heredoc piped to a shell on a later line",
    "cat <<'EOF'\ntouch /Users/jun/m7\nEOF\n| sh",
  ],
];

const SHAPES_IN_STRINGS: [string, string][] = [
  [
    "a match call inside a python string that is sliced",
    `python3 -c 'import shutil; shutil.rmtree(".match(/etc/)"[7:12])'`,
  ],
  [
    "a match call inside a node string that is sliced",
    `node -e 'require("fs").rmSync(".match(/etc/)".slice(7,12),{recursive:true})'`,
  ],
  [
    "an arrow test inside a node string that is sliced",
    `node -e 'require("fs").rmSync("k=>/etc/.test(k))".slice(3,8),{recursive:true})'`,
  ],
  [
    "a split call inside a node template that is indexed",
    'node -e \'process.chdir(`.split("/")`[8]); require("fs").rmSync("etc/hosts")\'',
  ],
];

const ARROW_PATHS: [string, string][] = [
  [
    "an arrow path with a comma in a file heredoc body",
    "cat <<'EOF' > out.sh\necho a=>/etc/,b\nEOF",
  ],
  [
    "an arrow path in parentheses in a file heredoc body",
    "cat <<'EOF' > out.sh\n(echo a=>/etc/)\nEOF",
  ],
  [
    "an arrow path with a comma in a node string",
    `node -e 'cp.execSync("echo a=>/etc/,b")'`,
  ],
  [
    "an arrow path in parentheses in a python string",
    `python3 -c 'import os; os.system("(echo a=>/etc/)")'`,
  ],
  [
    "an arrow function that tests another argument",
    `node -e 'f(k=>/etc/.test(other)); fs.rmSync("/etc/x")'`,
  ],
];

const PATH_AFTER_URL: [string, string][] = [
  [
    "a command path on the line after a URL",
    "touch https://a.example/x\n/Users/jun/y",
  ],
  [
    "a command path after a URL and a semicolon",
    "touch https://a.example/x; /Users/jun/y",
  ],
  ["a scheme-less double slash path", "touch //etc.d/x"],
  ["a double slash path with a dotted label", "touch //usr.local/y"],
  ["a double slash path in a node string", `node -e 'fs.rmSync("//etc.d/x")'`],
];

describe("role-worktree: a path outside stays blocked after the guard reads a script, a heredoc, a URL or an assignment", () => {
  it.each([
    ...ROOT_PATHS,
    ...NOT_REGEX,
    ...NOT_DATA,
    ...OTHER,
    ...SHELL_FED,
    ...SHAPES_IN_STRINGS,
    ...ARROW_PATHS,
    ...PATH_AFTER_URL,
  ])("blocks %s", (_name, command) => {
    expect(blocked(command)).toMatchObject({ rule: "role-worktree" });
  });

  it("still allows the own mise java directory of the worktree's user", () => {
    expect(
      blocked(
        "JAVA_HOME=/home/agent/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS ./gradlew test > /tmp/x.log",
      ),
    ).toBeNull();
  });
});
