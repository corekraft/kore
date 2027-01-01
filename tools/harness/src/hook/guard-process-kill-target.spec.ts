import { describe, expect, it } from "vitest";
import { madeUp, WAY } from "./guard-process-kill-support.js";
import { runs } from "./guard-process-kill-reader.js";
import {
  boundValues,
  killFinding,
  serviceFinding,
  targets,
  unresolvedWarning,
} from "./guard-process-kill-target.js";

const blocked = (text: string) => ({
  action: "block",
  rule: "process-kill-target",
  message: `[guard:process-kill-target] ${text} ${WAY}`,
});

const warned = (text: string) => ({
  action: "warn",
  rule: "process-kill-target",
  message: `[guard:process-kill-target] ${text}`,
});

const parentRefusal = blocked(
  "`kill` takes its target from a parent id that this command reads (`ps -o ppid`, `PPid` in /proc, `$PPID` or `pgrep -P`). A parent can be the user service of systemd, which holds the sessions, timers and writers of your user.",
);

describe("the targets of a kill", () => {
  it("reads a pid after a signal option, a signal number, and a double dash", () => {
    expect(targets(["-9", "4242"])).toEqual(["4242"]);
    expect(targets(["-s", "TERM", "1127"])).toEqual(["1127"]);
    expect(targets(["-n", "9", "--", "-4321"])).toEqual(["-4321"]);
  });

  it("drops a redirection and its file, and sends nothing for a zero signal or a list", () => {
    expect(targets(["2>", "/dev/null", "4242"])).toEqual(["4242"]);
    expect(targets(["-s", "0"])).toEqual([]);
    expect(targets(["-l"])).toEqual([]);
  });
});

describe("the variable values of a command", () => {
  it("gives each loop value and assignment by its name, and no value for an unset name", () => {
    const found = runs("for p in 4242 1127; do kill $p; done; q=9001");
    const values = boundValues(found);
    expect(values("p")).toEqual(["4242", "1127"]);
    expect(values("q")).toEqual(["9001"]);
    expect(values("missing")).toEqual([]);
  });
});

describe("a kill finding", () => {
  it("refuses a kill of pid 0 as the group of this shell", () => {
    const found = runs("kill 0");
    expect(killFinding(found, "kill 0", boundValues(found), madeUp)).toEqual(
      blocked(
        "`kill` with the target 0 sends the signal to every process in the group of this shell, which can hold the sessions of other lanes.",
      ),
    );
  });

  it("refuses a kill of an ancestor of this session", () => {
    const found = runs("kill -9 9001");
    expect(
      killFinding(found, "kill -9 9001", boundValues(found), madeUp),
    ).toEqual(
      blocked(
        "`kill` with the target 9001 stops pid 9001, an ancestor of this session, so it stops this session and the sessions above it.",
      ),
    );
  });

  it.each(["kill $PPID", "pgrep -P 1127 | xargs kill"])(
    "refuses a target from a parent read: %s",
    (command) => {
      const found = runs(command);
      expect(killFinding(found, command, boundValues(found), madeUp)).toEqual(
        parentRefusal,
      );
    },
  );

  it("resolves a pid from a variable and refuses the systemd pid it names", () => {
    const command = "pid=1127; kill $pid";
    const found = runs(command);
    expect(killFinding(found, command, boundValues(found), madeUp)).toEqual(
      blocked(
        "`kill` with the target $pid (1127) stops pid 1127, which is systemd and holds the sessions, timers and writers of your user.",
      ),
    );
  });

  it("allows a kill of a pid that is neither systemd nor an ancestor", () => {
    const found = runs("kill 4242");
    expect(
      killFinding(found, "kill 4242", boundValues(found), madeUp),
    ).toBeNull();
  });
});

describe("a group kill written with a variable", () => {
  it("refuses a group kill whose pid a variable holds, and keeps the minus in the report", () => {
    const command = "p=1127; kill -- -$p";
    const found = runs(command);
    expect(killFinding(found, command, boundValues(found), madeUp)).toEqual(
      blocked(
        "`kill` with the target -$p (-1127) stops the group of pid 1127, which is systemd and holds the sessions, timers and writers of your user.",
      ),
    );
  });

  it("refuses a group kill of an ancestor of this session, written with a variable", () => {
    const command = "p=9001; kill -- -$p";
    const found = runs(command);
    expect(killFinding(found, command, boundValues(found), madeUp)).toEqual(
      blocked(
        "`kill` with the target -$p (-9001) stops the group of pid 9001, an ancestor of this session, so it stops this session and the sessions above it.",
      ),
    );
  });

  it("refuses a group kill of every process, written with a variable that holds 1", () => {
    const command = "p=1; kill -- -$p";
    const found = runs(command);
    expect(killFinding(found, command, boundValues(found), madeUp)).toEqual(
      blocked(
        "`kill` with the target -$p (-1) stops every process of your user, which holds the sessions, timers and writers of all lanes.",
      ),
    );
  });

  it("allows a group kill written as the own shell pid $$", () => {
    const found = runs("kill -- -$$");
    expect(
      killFinding(found, "kill -- -$$", boundValues(found), madeUp),
    ).toBeNull();
  });
});

describe("a service finding", () => {
  it.each([
    [
      "systemctl --user stop user@1000.service",
      "`systemctl` with the verb stop and the unit user@1000.service stops a unit that holds the sessions of your user.",
    ],
    [
      "systemctl kill user-1000.slice",
      "`systemctl` with the verb kill and the unit user-1000.slice stops a unit that holds the sessions of your user.",
    ],
    [
      "systemctl --user exit",
      "`systemctl` with `--user` and the verb exit ends the user service of systemd, which holds the sessions, timers and writers of your user.",
    ],
    [
      "loginctl terminate-session 3",
      "`loginctl` with the verb terminate-session ends login sessions and the processes in them, which other lanes can share.",
    ],
  ])("refuses %s", (command, message) => {
    const found = runs(command);
    expect(serviceFinding(found, boundValues(found))).toEqual(blocked(message));
  });

  it("refuses a session unit named by a variable that the command sets", () => {
    const command = "u=user@1000.service; systemctl --user stop $u";
    const found = runs(command);
    expect(serviceFinding(found, boundValues(found))).toEqual(
      blocked(
        "`systemctl` with the verb stop and the unit $u (user@1000.service) stops a unit that holds the sessions of your user.",
      ),
    );
  });

  it("allows a stop of a unit that does not hold the sessions", () => {
    const command = "systemctl --user stop writer-9864.service";
    const found = runs(command);
    expect(serviceFinding(found, boundValues(found))).toBeNull();
  });
});

describe("a warning for a variable that the guard cannot resolve", () => {
  it("warns that a kill target from an unset variable cannot be checked", () => {
    const found = runs("kill $PID");
    expect(
      killFinding(found, "kill $PID", boundValues(found), madeUp),
    ).toBeNull();
    expect(unresolvedWarning(found, boundValues(found))).toEqual(
      warned(
        "`kill` with the target $PID names a pid that this command does not set, so the guard cannot check it. Run `kill <pid>` only with a pid that you started and whose command line you just read.",
      ),
    );
  });

  it("warns that a group kill from an unset variable cannot be checked", () => {
    const found = runs("kill -- -$p");
    expect(unresolvedWarning(found, boundValues(found))).toEqual(
      warned(
        "`kill` with the target -$p names a pid that this command does not set, so the guard cannot check it. Run `kill <pid>` only with a pid that you started and whose command line you just read.",
      ),
    );
  });

  it("warns that a unit from an unset variable cannot be checked", () => {
    const command = "systemctl --user stop $unit";
    const found = runs(command);
    expect(serviceFinding(found, boundValues(found))).toBeNull();
    expect(unresolvedWarning(found, boundValues(found))).toEqual(
      warned(
        "`systemctl` with the verb stop and the unit $unit names a unit that this command does not set, so the guard cannot check it. Write the name of the unit in the command, so that the guard can check it.",
      ),
    );
  });

  it.each([
    "pid=4242; kill $pid",
    "kill 4242",
    "kill -- -$$",
    "p=4242; kill -- -$p",
    "unit=writer-9864.service; systemctl --user stop $unit",
  ])(
    "says nothing when the command names or sets the target: %s",
    (command) => {
      const found = runs(command);
      expect(unresolvedWarning(found, boundValues(found))).toBeNull();
    },
  );
});

describe("a group sign on a target that is not the own shell", () => {
  it.each([
    ["kill -- -$!", "-$!"],
    ["kill -- -%1", "-%1"],
    ["kill -- -$(cat writer.pid)", "-$(cat writer.pid)"],
  ])(
    "warns that the target of %s cannot be checked, as an unknown pid",
    (command, target) => {
      const found = runs(command);
      expect(
        killFinding(found, command, boundValues(found), madeUp),
      ).toBeNull();
      expect(unresolvedWarning(found, boundValues(found))).toEqual(
        warned(
          `\`kill\` with the target ${target} names a pid that this command does not set, so the guard cannot check it. Run \`kill <pid>\` only with a pid that you started and whose command line you just read.`,
        ),
      );
    },
  );
});
