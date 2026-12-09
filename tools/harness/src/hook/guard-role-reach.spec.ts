import { describe, expect, it } from "vitest";
import {
  pathsIn,
  withoutAssignments,
  withoutDataHeredocs,
  withoutSedScript,
} from "./guard-role-reach.js";

const DIR = "/repo/tools/kore";

describe("pathsIn: a word names a path only where a path can stand", () => {
  it("reads an absolute path and a parent climb from a word", () => {
    expect(pathsIn("/etc/hosts", DIR, false)).toEqual(["/etc/hosts"]);
    expect(pathsIn(">/etc/hosts", DIR, false)).toEqual(["/etc/hosts"]);
    expect(pathsIn("../../x", DIR, false)).toEqual(["../../x"]);
    expect(pathsIn("--out=/etc/x", DIR, false)).toEqual(["/etc/x"]);
  });

  it("does not read a URL as a path", () => {
    expect(
      pathsIn("repoURL=https://github.com/corekraft/kore.git", DIR, false),
    ).toEqual([]);
    expect(pathsIn("svn+ssh://host.example.test/sessions", DIR, false)).toEqual(
      [],
    );
    expect(pathsIn("l(//evil.example/x.png)", DIR, false)).toEqual([]);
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

  it("drops a root or one-component absolute token from a script, as a regex or a suffix", () => {
    expect(pathsIn('.replace(/^\\s*\\/\\/.*$/gm,"")', DIR, true)).toEqual([]);
    expect(pathsIn("filter(([k])=>/barrel|test/.test(k))", DIR, true)).toEqual(
      [],
    );
    expect(pathsIn('S+"/by-label.json"', DIR, true)).toEqual([]);
    expect(pathsIn("`infra/${e}/environment.yaml`", DIR, true)).toEqual([]);
  });

  it("keeps a path of two components or more, and a home path, in a script", () => {
    expect(pathsIn('fs.writeFileSync("/home/agent/x", "")', DIR, true)).toEqual(
      ["/home/agent/x"],
    );
    expect(pathsIn("open('/home/agent/.claude/p/x.txt')", DIR, true)).toEqual([
      "/home/agent/.claude/p/x.txt",
    ]);
    expect(pathsIn("rmSync('~/x')", DIR, true)).toEqual(["~/x"]);
    expect(pathsIn("execSync('cp a /etc/y')", DIR, true)).toEqual(["/etc/y"]);
  });

  it("keeps a one-component absolute path in a word that is not a script", () => {
    expect(pathsIn("/etc", DIR, false)).toEqual(["/etc"]);
  });
});

describe("withoutAssignments: a leading environment assignment names no path", () => {
  it("drops a leading assignment and keeps the command", () => {
    expect(
      withoutAssignments([
        "JAVA_HOME=/home/agent/.local/share/mise/java",
        "PATH=/x/bin:$PATH",
        "./gradlew",
        "test",
      ]),
    ).toEqual(["./gradlew", "test"]);
  });

  it("keeps a git environment assignment", () => {
    expect(
      withoutAssignments(["GIT_DIR=../other/.git", "git", "commit"]),
    ).toEqual(["GIT_DIR=../other/.git", "git", "commit"]);
  });

  it("keeps an assignment that follows the command", () => {
    expect(withoutAssignments(["env", "A=/etc/x", "cmd"])).toEqual([
      "env",
      "A=/etc/x",
      "cmd",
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

describe("withoutDataHeredocs: a quoted heredoc that cat or tee writes is data", () => {
  const BODY = "const norm = (s) => s.replace(/{{x}}/g, 'a');";

  it("removes the body and the terminator and keeps the command line", () => {
    expect(withoutDataHeredocs(`cat > /tmp/a.mjs <<'EOF'\n${BODY}\nEOF`)).toBe(
      "cat > /tmp/a.mjs <<'EOF'",
    );
  });

  it("keeps every command after the terminator", () => {
    expect(
      withoutDataHeredocs(
        `cat >> a.ts <<"EOF"\n${BODY}\nEOF\ncd /home/agent/development/corekraft/kore`,
      ),
    ).toBe('cat >> a.ts <<"EOF"\ncd /home/agent/development/corekraft/kore');
  });

  it("removes a body whose terminator is indented by <<-", () => {
    expect(withoutDataHeredocs("tee a <<-'EOF'\n\tbody\n\tEOF\nls")).toBe(
      "tee a <<-'EOF'\nls",
    );
  });

  it("keeps the body of an unquoted delimiter, which the shell expands", () => {
    const command = `cat > a <<EOF\n$(cd /etc)\nEOF`;

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the body when an interpreter reads it", () => {
    for (const first of [
      "python3 - <<'EOF'",
      "node - <<'EOF'",
      "bash <<'EOF'",
    ]) {
      const command = `${first}\nrm /etc/x\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("keeps the body when cat pipes it on", () => {
    const command = "cat <<'EOF' | bash\nrm /etc/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the rest of the command when the terminator is missing", () => {
    const command = "cat > a <<'EOF'\nrm /etc/x";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("leaves a command with no heredoc as it is", () => {
    expect(withoutDataHeredocs("cat a <<< b\nls")).toBe("cat a <<< b\nls");
  });
});
