import { describe, expect, it } from "vitest";
import {
  checkProcessKill,
  checkProcessKillTarget,
  processKillWarning,
} from "./guard-process-kill.js";
import { madeUp, rule, WAY } from "./guard-process-kill-support.js";

const refused = (text: string) => `[guard:process-kill-target] ${text} ${WAY}`;

describe("a stop of the user service, of a unit that holds the sessions, or of the logins", () => {
  it.each([
    "systemctl --user stop user@1000.service",
    "systemctl --user kill user@1000.service",
    "systemctl --user kill --signal=KILL user@1000.service",
    "systemctl --user stop user-1000.slice",
    "systemctl --user stop session-3.scope",
    "systemctl --user stop user@1000",
    "systemctl --user restart user@1000.service",
    "systemctl restart user-1000.slice",
    "systemctl try-restart session-3.scope",
    "systemctl isolate user@1000.service",
    "systemctl -s KILL kill user@1000",
    "systemctl --signal KILL kill user@1000",
    "systemctl -M host kill user@1000",
    "systemctl -H host kill user@1000",
    "systemctl stop user@$(id -u)",
    "systemctl stop user@$UID",
    "systemctl --user stop user@${UID}.service",
    "systemctl stop user-$UID.slice",
    "systemctl --user stop session-$XDG_SESSION_ID.scope",
    "systemctl stop user@*",
    "systemctl --user exit",
    "systemctl --user -p Foo exit",
    "systemctl -p Foo stop user@1000",
    "systemctl --unknown-option stop user@1000",
    "systemctl --unknown-option value stop user@1000",
    "u=user@1000.service; systemctl --user stop $u",
    "loginctl terminate-user agent",
    "loginctl terminate-session 3",
    "loginctl kill-user agent",
    "loginctl kill-session 3",
    "loginctl --no-pager kill-session 3",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill-target");
  });

  it.each([
    ["a .service unit", "systemctl stop systemd-logind.service"],
    ["a .service unit with no suffix", "systemctl stop systemd-logind"],
    ["a .scope unit", "systemctl stop session-3.scope"],
    ["a .slice unit", "systemctl stop user-1000.slice"],
    [
      "the user manager instance with .service",
      "systemctl --user stop user@1000.service",
    ],
    [
      "the user manager instance with no suffix",
      "systemctl --user stop user@1000",
    ],
  ])("refuses %s: %s", (_form, command) => {
    expect(rule(command)).toBe("process-kill-target");
  });

  it.each([
    "systemctl --user stop writer-9864.service",
    "systemctl --user status user@1000.service",
    "systemctl --user stop $unit",
    "systemctl status user@1000",
    "systemctl --user stop my-own.service",
    "loginctl list-sessions",
    "loginctl user-status agent",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("the refusal of a stop of a service or a login", () => {
  it("names the exit of the user service and why it stops every session", () => {
    expect(
      checkProcessKillTarget("systemctl --user exit", madeUp)?.message,
    ).toBe(
      refused(
        "`systemctl` with `--user` and the verb exit ends the user service of systemd, which holds the sessions, timers and writers of your user.",
      ),
    );
  });

  it("names the unit that holds the sessions", () => {
    expect(
      checkProcessKillTarget("systemctl --user stop user@1000.service", madeUp)
        ?.message,
    ).toBe(
      refused(
        "`systemctl` with the verb stop and the unit user@1000.service stops a unit that holds the sessions of your user.",
      ),
    );
  });

  it("names a system-wide stop of a unit that holds the sessions", () => {
    expect(
      checkProcessKillTarget("systemctl kill user-1000.slice", madeUp)?.message,
    ).toBe(
      refused(
        "`systemctl` with the verb kill and the unit user-1000.slice stops a unit that holds the sessions of your user.",
      ),
    );
  });
});

describe("a system-wide stop or kill of a unit that holds the sessions, without --user", () => {
  it.each([
    "systemctl stop user@1000.service",
    "systemctl kill user-1000.slice",
    "systemctl stop session-3.scope",
    "systemctl kill --signal=KILL user@1000.service",
    "u=user@1000.service; systemctl stop $u",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill-target");
  });

  it.each([
    "systemctl stop writer-9864.service",
    "systemctl status user@1000.service",
    "systemctl stop $unit",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("a stop of a unit from a variable that the command does not set", () => {
  it.each(["systemctl --user stop $unit", "systemctl stop $unit"])(
    "is allowed and warns: %s",
    (command) => {
      expect(checkProcessKill(command)).toBeNull();
      const warning = processKillWarning(command);
      expect(warning?.action).toBe("warn");
      expect(warning?.rule).toBe("process-kill-target");
    },
  );

  it("warns in one line that names the unit, and says how to set it", () => {
    expect(processKillWarning("systemctl --user stop $unit")).toEqual({
      action: "warn",
      rule: "process-kill-target",
      message:
        "[guard:process-kill-target] `systemctl` with the verb stop and the unit $unit names a unit that this command does not set, so the guard cannot check it. Write the name of the unit in the command, so that the guard can check it.",
    });
  });

  it.each([
    "unit=writer-9864.service; systemctl --user stop $unit",
    "u=user@1000.service; systemctl stop $u",
  ])("does not warn when the command sets the unit: %s", (command) => {
    expect(processKillWarning(command)).toBeNull();
  });
});
