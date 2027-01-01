import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateBash } from "./guard-bash.js";
import {
  checkProcessKill,
  checkProcessKillTarget,
  processKillWarning,
} from "./guard-process-kill.js";
import { madeUp, rule, WAY } from "./guard-process-kill-support.js";
import { procfsTable, type ProcessTable } from "./guard-process-table.js";
import type { GuardContext } from "./guard-verdict.js";

vi.mock("node:fs", () => ({ readFileSync: vi.fn() }));

afterEach(() => {
  vi.mocked(readFileSync).mockReset();
});

const refused = (text: string) => `[guard:process-kill-target] ${text} ${WAY}`;

describe("a stop of pid 0 or pid 1", () => {
  it.each(["kill 0", "kill -9 0", "kill -- 1", "kill -s TERM 1", "kill 1 2"])(
    "is refused: %s",
    (command) => {
      expect(rule(command)).toBe("process-kill-target");
    },
  );
});

describe("a stop of systemd, of its group, or of an ancestor of the session", () => {
  it.each([
    "kill 1127",
    "kill -9 1127",
    "kill -s TERM 1127",
    "kill -- -1127",
    "pid=1127; kill $pid",
    "for p in 4242 1127; do kill $p; done",
    "kill 9001",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill-target");
  });

  it.each([
    "kill 4242",
    "kill 9999",
    "kill -9 -- -4321",
    "kill -0 1",
    "sleep 60 & pid=$!; kill $pid",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("a kill whose target a parent read gives", () => {
  it.each([
    'ppid=$(ps -o ppid= -p 601783); kill "$ppid"',
    "kill $(ps -o ppid= -p 601783)",
    "ps -o pid,ppid -p 601783 | xargs -r kill",
    "kill $PPID",
    'kill -9 "${PPID}"',
    "ppid=$(awk '/PPid/ {print $2}' /proc/601783/status); kill $ppid",
    "p=$(pgrep -P 601783); kill $p",
    "pgrep -P 601783 | xargs kill",
    "kill $(ps -oppid= -p 5)",
    "pgrep -P1127 | xargs kill",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill-target");
  });

  it.each([
    "ps -o ppid= -p 601783; kill 4242",
    "ps -o ppid= -p 601783",
    "echo $PPID",
    "pgrep -P 601783",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("the refusal of a stop that names what, why and the way out", () => {
  it("refuses pid 0 as the group of this shell", () => {
    expect(checkProcessKillTarget("kill 0", madeUp)?.message).toBe(
      refused(
        "`kill` with the target 0 sends the signal to every process in the group of this shell, which can hold the sessions of other lanes.",
      ),
    );
  });

  it.each(["kill 1", "kill -9 1", "kill +1", "kill 01"])(
    "refuses pid 1 as the init of the host: %s",
    (command) => {
      expect(checkProcessKillTarget(command, madeUp)?.message).toBe(
        refused(
          `\`kill\` with the target ${command.split(" ").pop() ?? ""} stops pid 1, the init of the host, which holds every session, timer and writer.`,
        ),
      );
    },
  );

  it.each(["kill -9 -1", "kill -- -1", "kill -s TERM -- -1"])(
    "refuses pid -1 as every process of the user: %s",
    (command) =>
      expect(checkProcessKillTarget(command, madeUp)?.message).toBe(
        refused(
          "`kill` with the target -1 stops every process of your user, which holds the sessions, timers and writers of all lanes.",
        ),
      ),
  );

  it("refuses an ancestor of the session", () => {
    expect(checkProcessKillTarget("kill 9001", madeUp)?.message).toBe(
      refused(
        "`kill` with the target 9001 stops pid 9001, an ancestor of this session, so it stops this session and the sessions above it.",
      ),
    );
  });

  it("refuses the incident shape, a parent id read in the same command", () => {
    expect(
      checkProcessKillTarget(
        'ppid=$(ps -o ppid= -p 601783); kill "$ppid"',
        madeUp,
      )?.message,
    ).toBe(
      refused(
        "`kill` takes its target from a parent id that this command reads (`ps -o ppid`, `PPid` in /proc, `$PPID` or `pgrep -P`). A parent can be the user service of systemd, which holds the sessions, timers and writers of your user.",
      ),
    );
  });
});

describe("a pid that the guard cannot resolve from a variable", () => {
  it("warns in one line and lets the command run", () => {
    expect(checkProcessKill("kill $PID")).toBeNull();
    expect(processKillWarning("kill $PID")).toEqual({
      action: "warn",
      rule: "process-kill-target",
      message:
        "[guard:process-kill-target] `kill` with the target $PID names a pid that this command does not set, so the guard cannot check it. Run `kill <pid>` only with a pid that you started and whose command line you just read.",
    });
  });

  it.each(["kill $(cat run.txt)", "pid=$(cat run.txt); kill $pid"])(
    "warns: %s",
    (command) => {
      expect(processKillWarning(command)?.action).toBe("warn");
    },
  );

  it.each([
    "sleep 30 & pid=$!; kill $pid",
    "kill $(cat server.pid)",
    "kill %1",
    "pid=4242; kill $pid",
    "kill -s 0 $PID",
  ])("does not warn: %s", (command) => {
    expect(processKillWarning(command)).toBeNull();
  });
});

describe("a kill of an own child", () => {
  it.each(["sleep 30 & pid=$!; kill $pid", "sleep 30 & kill $!"])(
    "is allowed with no warning: %s",
    (command) => {
      expect({
        refusal: checkProcessKill(command),
        target: checkProcessKillTarget(command, madeUp),
        warning: processKillWarning(command),
      }).toEqual({
        refusal: null,
        target: null,
        warning: null,
      });
    },
  );
});

describe("the process table", () => {
  it("is read only for a kill that names a pid", () => {
    const nameOf = vi.fn((_pid: number): string | undefined => undefined);
    const ancestorsOfSession = vi.fn((): readonly number[] => []);
    const spied: ProcessTable = { nameOf, ancestorsOfSession };
    checkProcessKillTarget("git status", spied);
    checkProcessKillTarget("kill $PID", spied);
    checkProcessKillTarget("systemctl --user stop writer.service", spied);
    expect(nameOf).not.toHaveBeenCalled();
    expect(ancestorsOfSession).not.toHaveBeenCalled();
    checkProcessKillTarget("kill 4242", spied);
    expect(nameOf).toHaveBeenCalledWith(4242);
    expect(ancestorsOfSession).toHaveBeenCalled();
  });
});

describe("a process table that cannot read /proc", () => {
  const unreadable = procfsTable(() => undefined);

  it("keeps a kill of pid 1 refused, with no throw", () => {
    expect(() => checkProcessKillTarget("kill 1", unreadable)).not.toThrow();
    expect(checkProcessKillTarget("kill 1", unreadable)?.message).toBe(
      refused(
        "`kill` with the target 1 stops pid 1, the init of the host, which holds every session, timer and writer.",
      ),
    );
  });

  it("allows a kill of a pid whose entry does not exist, with no throw", () => {
    expect(() => checkProcessKillTarget("kill 4242", unreadable)).not.toThrow();
    expect(checkProcessKillTarget("kill 4242", unreadable)).toBeNull();
  });

  it("gives the finding with the path, the code and the way on a read error that is not a missing entry", () => {
    const denied = procfsTable(() => {
      throw Object.assign(new Error("EACCES: permission denied"), {
        code: "EACCES",
      });
    });
    expect(checkProcessKillTarget("kill 4242", denied)?.message).toBe(
      refused(
        "The guard cannot read `/proc/4242/comm` (EACCES), so it cannot tell if this pid holds sessions of your user.",
      ),
    );
  });
});

describe("a read error of /proc through evaluateBash", () => {
  const readError =
    "The guard cannot read `/proc/4242/comm` (EACCES), so it cannot tell if this pid holds sessions of your user.";

  const context = (mode: "audit" | "enforce"): GuardContext => ({
    root: "/repo",
    cwd: "/repo",
    home: "/home/test",
    verifiedBash: true,
    readFile: () => Promise.reject(new Error("no file in this unit")),
    globMatches: () => Promise.resolve(false),
    modeOf: (name) => (name === "process-kill-target" ? mode : "enforce"),
    denyRules: [],
  });

  const denyProc = () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw Object.assign(new Error("EACCES: permission denied"), {
        code: "EACCES",
      });
    });
  };

  it("warns in audit and lets the call run", async () => {
    denyProc();
    expect(await evaluateBash("kill 4242", context("audit"))).toEqual({
      action: "warn",
      rule: "process-kill-target",
      message: `[guard:process-kill-target] ${readError} ${WAY}`,
      rules: ["process-kill-target"],
    });
  });

  it("refuses the call in enforce", async () => {
    denyProc();
    expect(await evaluateBash("kill 4242", context("enforce"))).toEqual({
      action: "block",
      rule: "process-kill-target",
      message: `[guard:process-kill-target] ${readError} ${WAY}`,
    });
  });

  it.each(["audit", "enforce"] as const)(
    "still refuses a pkill in the same command in %s",
    async (mode) => {
      denyProc();
      expect(await evaluateBash("kill 4242; pkill x", context(mode))).toEqual({
        action: "block",
        rule: "process-kill",
        message:
          "[guard:process-kill] `pkill` stops each process that matches, also the sessions of other lanes. " +
          "Instead, stop your own background command by its task id, or run `kill <pid>` with the pid that you started (`pid=$!`). " +
          "If you do not know the pid, ask your lead.",
      });
    },
  );
});

describe("a non-read error from the process table", () => {
  const failure = new Error("boom in the process table");
  const broken: ProcessTable = {
    nameOf: () => {
      throw failure;
    },
    ancestorsOfSession: () => [],
  };

  const context = (mode: "audit" | "enforce"): GuardContext => ({
    root: "/repo",
    cwd: "/repo",
    home: "/home/test",
    verifiedBash: true,
    readFile: () => Promise.reject(new Error("no file in this unit")),
    globMatches: () => Promise.resolve(false),
    modeOf: (name) => (name === "process-kill-target" ? mode : "enforce"),
    denyRules: [],
  });

  it("rethrows it instead of putting it in the read failure message", () => {
    let caught: unknown;
    try {
      checkProcessKillTarget("kill 4242", broken);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(failure);
  });

  it("warns in audit and runs the call", async () => {
    expect(await evaluateBash("kill 4242", context("audit"), broken)).toEqual({
      action: "warn",
      rule: "process-kill-target",
      message:
        "[guard:process-kill-target] The rule `process-kill-target` could not judge this command (boom in the process table). The command runs in audit. Report this fault to the harness owner.",
      rules: ["process-kill-target"],
    });
  });

  it("refuses the call in enforce", async () => {
    expect(await evaluateBash("kill 4242", context("enforce"), broken)).toEqual(
      {
        action: "block",
        rule: "process-kill-target",
        message:
          "[guard:process-kill-target] The rule `process-kill-target` could not judge this command (boom in the process table). The command is refused in enforce. Report this fault to the harness owner.",
      },
    );
  });
});
