import { describe, expect, it } from "vitest";
import { evaluateBash } from "./guard-bash.js";
import {
  checkProcessKillTarget,
  processKillWarning,
} from "./guard-process-kill.js";
import { madeUp, WAY } from "./guard-process-kill-support.js";
import { procfsTable } from "./guard-process-table.js";
import type { GuardContext } from "./guard-verdict.js";

const refused = (text: string) => `[guard:process-kill-target] ${text} ${WAY}`;
const warned = (text: string) => `[guard:process-kill-target] ${text}`;

const unreadable = procfsTable(() => {
  throw Object.assign(new Error("EACCES: permission denied"), {
    code: "EACCES",
  });
});

const readText =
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

const rows = [
  {
    name: "a typed pid number",
    run: () => checkProcessKillTarget("kill 1", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target 1 stops pid 1, the init of the host, which holds every session, timer and writer.",
      ),
    },
  },
  {
    name: "a signed pid number +1",
    run: () => checkProcessKillTarget("kill +1", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target +1 stops pid 1, the init of the host, which holds every session, timer and writer.",
      ),
    },
  },
  {
    name: "pid 0",
    run: () => checkProcessKillTarget("kill 0", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target 0 sends the signal to every process in the group of this shell, which can hold the sessions of other lanes.",
      ),
    },
  },
  {
    name: "pid -1",
    run: () => checkProcessKillTarget("kill -- -1", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target -1 stops every process of your user, which holds the sessions, timers and writers of all lanes.",
      ),
    },
  },
  {
    name: "an ancestor of the session",
    run: () => checkProcessKillTarget("kill 9001", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target 9001 stops pid 9001, an ancestor of this session, so it stops this session and the sessions above it.",
      ),
    },
  },
  {
    name: "a variable pid",
    run: () => checkProcessKillTarget("pid=1127; kill $pid", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`kill` with the target $pid (1127) stops pid 1127, which is systemd and holds the sessions, timers and writers of your user.",
      ),
    },
  },
  {
    name: "a typed session unit",
    run: () =>
      checkProcessKillTarget("systemctl --user stop user@1000.service", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`systemctl` with the verb stop and the unit user@1000.service stops a unit that holds the sessions of your user.",
      ),
    },
  },
  {
    name: "a variable unit",
    run: () =>
      checkProcessKillTarget(
        "u=user@1000.service; systemctl --user stop $u",
        madeUp,
      ),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`systemctl` with the verb stop and the unit $u (user@1000.service) stops a unit that holds the sessions of your user.",
      ),
    },
  },
  {
    name: "kill -9 with an unset variable",
    run: () => processKillWarning("kill -9 $p"),
    expected: {
      action: "warn",
      rule: "process-kill-target",
      message: warned(
        "`kill` with the target $p names a pid that this command does not set, so the guard cannot check it. Run `kill <pid>` only with a pid that you started and whose command line you just read.",
      ),
    },
  },
  {
    name: "an unset variable unit",
    run: () => processKillWarning("systemctl --user stop $unit"),
    expected: {
      action: "warn",
      rule: "process-kill-target",
      message: warned(
        "`systemctl` with the verb stop and the unit $unit names a unit that this command does not set, so the guard cannot check it. Write the name of the unit in the command, so that the guard can check it.",
      ),
    },
  },
  {
    name: "systemctl exit",
    run: () => checkProcessKillTarget("systemctl --user exit", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`systemctl` with `--user` and the verb exit ends the user service of systemd, which holds the sessions, timers and writers of your user.",
      ),
    },
  },
  {
    name: "loginctl",
    run: () => checkProcessKillTarget("loginctl terminate-session 3", madeUp),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(
        "`loginctl` with the verb terminate-session ends login sessions and the processes in them, which other lanes can share.",
      ),
    },
  },
  {
    name: "a /proc read that fails",
    run: () => checkProcessKillTarget("kill 4242", unreadable),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(readText),
    },
  },
  {
    name: "a failed read in audit",
    run: () => evaluateBash("kill 4242", context("audit"), unreadable),
    expected: {
      action: "warn",
      rule: "process-kill-target",
      message: refused(readText),
      rules: ["process-kill-target"],
    },
  },
  {
    name: "a failed read in enforce",
    run: () => evaluateBash("kill 4242", context("enforce"), unreadable),
    expected: {
      action: "block",
      rule: "process-kill-target",
      message: refused(readText),
    },
  },
];

describe("the texts of the rule in one form", () => {
  it.each(rows)("$name", async ({ run, expected }) => {
    expect(await run()).toEqual(expected);
  });
});
