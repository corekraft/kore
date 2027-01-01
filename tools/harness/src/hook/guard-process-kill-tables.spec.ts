import { describe, expect, it } from "vitest";
import * as tables from "./guard-process-kill-tables.js";

describe("the words that the process-kill rule reads", () => {
  it("counts pkill and killall as a stop by name, and kill not", () => {
    expect([...tables.BY_NAME]).toEqual(["pkill", "killall"]);
  });

  it("counts each program that lists processes as a search", () => {
    expect([...tables.SEARCHES]).toEqual([
      "pgrep",
      "pidof",
      "ps",
      "lsof",
      "fuser",
    ]);
  });

  it("reads a script behind each shell, and behind no other program", () => {
    for (const shell of ["bash", "sh", "zsh", "dash", "ksh", "su"]) {
      expect(tables.SHELLS.has(shell)).toBe(true);
    }
    expect(tables.SHELLS.has("cat")).toBe(false);
  });

  it("looks through each wrapper, and knows which of its options take a value", () => {
    expect(tables.WRAPPERS.get("sudo")).toContain("u");
    expect(tables.WRAPPERS.get("timeout")).toContain("s");
    expect(tables.WRAPPERS.get("nohup")).toBe("");
    expect(tables.WRAPPERS.has("kill")).toBe(false);
  });

  it("skips each shell keyword that stands before a program", () => {
    for (const word of ["if", "then", "do", "while", "!", "{", "--"]) {
      expect(tables.LEADS.has(word)).toBe(true);
    }
    expect(tables.LEADS.has("kill")).toBe(false);
  });

  it("knows the ssh options that take a value", () => {
    expect(tables.SSH_VALUED).toContain("i");
    expect(tables.SSH_VALUED).toContain("p");
    expect(tables.SSH_VALUED).not.toContain("t");
  });
});

describe("what one word of a command means", () => {
  it.each([
    ["kill -1 as a target", "-1", true],
    ["a padded form of it", "-01", true],
    ["a process group", "-100", false],
    ["the signal 15", "-15", false],
  ])("reads %s as every process: %s", (_what, word, every) => {
    expect(tables.EVERY_PROCESS.test(word)).toBe(every);
  });

  it.each(["1234", "-1234", "%1", "%make", "$!", "$$"])(
    "reads %s as a target that names its process",
    (word) => {
      expect(tables.PROCESS_ID.test(word)).toBe(true);
    },
  );

  it.each(["$PID", "$(pgrep node)", "node"])(
    "does not read %s as a target that names its process",
    (word) => {
      expect(tables.PROCESS_ID.test(word)).toBe(false);
    },
  );

  it.each([
    ["$(cat run/server.pid)", true],
    ["$(cat server.pid 2>/dev/null)", true],
    ["$(cat pids.txt)", false],
    ["$(cat a.pid; pgrep node)", false],
    ["$(cat $(pgrep node).pid)", false],
  ])("reads %s as a pid file: %s", (word, named) => {
    expect(tables.PID_FILE.test(word)).toBe(named);
  });

  it("finds the variable that a word expands, and only a whole one", () => {
    expect(tables.VARIABLE.exec("$pid")?.[1]).toBe("pid");
    expect(tables.VARIABLE.exec("${pid}")?.[1]).toBe("pid");
    expect(tables.VARIABLE.test("$pid.log")).toBe(false);
  });

  it("splits an assignment into its name and its value", () => {
    expect(tables.ASSIGNMENT.exec("pids+=$(pgrep x)")?.slice(1)).toEqual([
      "pids",
      "$(pgrep x)",
    ]);
    expect(tables.ASSIGNMENT.test("--name=x")).toBe(false);
  });

  it("finds a redirect, and one that takes the next word as its file", () => {
    expect(tables.REDIRECT.test("2>/dev/null")).toBe(true);
    expect(tables.BARE_REDIRECT.test("2>")).toBe(true);
    expect(tables.BARE_REDIRECT.test("2>/dev/null")).toBe(false);
    expect(tables.REDIRECT.test("1234")).toBe(false);
  });

  it("reads each kill option of fuser, and its list options not", () => {
    for (const option of ["-k", "-ki", "-mk", "--kill"]) {
      expect(tables.FUSER_KILLS.test(option)).toBe(true);
    }
    expect(tables.FUSER_KILLS.test("-v")).toBe(false);
    expect(tables.FUSER_KILLS.test("-KILL")).toBe(false);
  });

  it("knows the kill options that send no signal", () => {
    for (const option of ["-0", "-l", "-L"]) {
      expect(tables.SENDS_NOTHING.test(option)).toBe(true);
    }
    expect(tables.SENDS_NOTHING.test("-9")).toBe(false);
  });

  it("finds the tag of a heredoc, and whether quotes make it plain text", () => {
    expect(tables.HEREDOC.exec("<<'EOF'")?.slice(1)).toEqual(["", "'", "EOF"]);
    expect(tables.HEREDOC.exec("<<-END")?.slice(1)).toEqual(["", "", "END"]);
    expect(tables.HEREDOC.test("<<<text")).toBe(false);
  });
});

describe("the text that holds names and runs no program", () => {
  const commandsIn = (text: string): string =>
    tables.DATA.reduce((rest, data) => rest.replace(data, ";"), text);

  it.each([
    ["an array literal", "banned=(pkill killall)"],
    ["a test expression", "[[ $c == pkill ]]"],
    ["a case pattern", "case $c in pkill|killall) echo no;; esac"],
  ])("drops the names in %s", (_what, text) => {
    expect(commandsIn(text)).not.toContain("pkill");
  });

  it.each([
    ["an array that a substitution fills", "pids=($(pgrep node))"],
    ["the command of a case arm", "case $c in a) pkill node;; esac"],
  ])("keeps the program in %s", (_what, text) => {
    expect(commandsIn(text)).toMatch(/p(k|g)(ill|rep) node/);
  });
});

describe("a read of a parent id", () => {
  it.each(["ps -oppid= -p 5", "pgrep -P1127", "ps -o pid,ppid"])(
    "matches %s",
    (command) => {
      expect(tables.PARENT_READ.test(command)).toBe(true);
    },
  );
});

describe("a unit that holds the sessions", () => {
  it.each([
    ["a .service unit", "systemd-logind.service"],
    ["a .service unit with no suffix", "systemd-logind"],
    ["a .scope unit", "session-3.scope"],
    ["a .slice unit", "user-1000.slice"],
    ["the user manager instance with .service", "user@1000.service"],
    ["the user manager instance with no suffix", "user@1000"],
    ["the user manager instance from a command substitution", "user@$(id -u)"],
    ["the user manager instance from a variable", "user@$UID"],
    [
      "the user manager instance from a braced variable with suffix",
      "user@${UID}.service",
    ],
    ["a slice from a variable", "user-$UID.slice"],
    ["a scope from a variable", "session-$XDG_SESSION_ID.scope"],
    ["the user manager instance from a glob", "user@*"],
  ])("matches %s: %s", (_form, unit) => {
    expect(tables.SESSION_UNIT.test(unit)).toBe(true);
  });
});

describe("the advice of a refusal", () => {
  it("tells the agent how to stop its own process without a search", () => {
    expect(tables.ADVICE).toContain("task id");
    expect(tables.ADVICE).toContain("`kill <pid>`");
    expect(tables.OWN_PID).toContain("pid=$!");
  });
});
