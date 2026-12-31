import { describe, expect, it } from "vitest";
import { checkProcessKill, processKill } from "./guard-process-kill.js";
import { madeUp, rule, WAY } from "./guard-process-kill-support.js";

const refused = (text: string) => `[guard:process-kill] ${text} ${WAY}`;

describe("a stop of the user service, of a unit that holds the sessions, or of the logins", () => {
  it.each([
    "systemctl --user stop user@1000.service",
    "systemctl --user kill user@1000.service",
    "systemctl --user kill --signal=KILL user@1000.service",
    "systemctl --user stop user-1000.slice",
    "systemctl --user stop session-3.scope",
    "systemctl --user exit",
    "u=user@1000.service; systemctl --user stop $u",
    "loginctl terminate-user agent",
    "loginctl terminate-session 3",
    "loginctl kill-user agent",
    "loginctl kill-session 3",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });

  it.each([
    "systemctl --user stop writer-9864.service",
    "systemctl --user status user@1000.service",
    "systemctl --user stop $unit",
    "loginctl list-sessions",
    "loginctl user-status agent",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("the refusal of a stop of a service or a login", () => {
  it("names the exit of the user service and why it stops every session", () => {
    expect(checkProcessKill("systemctl --user exit", madeUp)?.message).toBe(
      refused(
        "`systemctl --user exit` ends the user service of systemd, which holds the sessions, timers and writers of your user.",
      ),
    );
  });

  it("names the unit that holds the sessions", () => {
    expect(
      checkProcessKill("systemctl --user stop user@1000.service", madeUp)
        ?.message,
    ).toBe(
      refused(
        "`systemctl --user stop user@1000.service` stops a unit that holds the sessions of your user.",
      ),
    );
  });

  it("names a system-wide stop of a unit that holds the sessions", () => {
    expect(
      checkProcessKill("systemctl kill user-1000.slice", madeUp)?.message,
    ).toBe(
      refused(
        "`systemctl kill user-1000.slice` stops a unit that holds the sessions of your user.",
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
    expect(rule(command)).toBe("process-kill");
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
      const found = processKill(command, madeUp);
      expect(found.refusal).toBeNull();
      expect(found.warning?.action).toBe("warn");
    },
  );

  it("warns in one line that names the unit, and says the command runs", () => {
    expect(processKill("systemctl --user stop $unit", madeUp).warning).toEqual({
      action: "warn",
      rule: "process-kill",
      message:
        "[guard:process-kill] `systemctl --user stop $unit` names a unit that this command does not set, so the guard cannot check it. The command runs. Name the unit in the command, such as `systemctl --user stop <unit>`, so the guard can check it.",
    });
  });

  it.each([
    "unit=writer-9864.service; systemctl --user stop $unit",
    "u=user@1000.service; systemctl stop $u",
  ])("does not warn when the command sets the unit: %s", (command) => {
    expect(processKill(command, madeUp).warning).toBeNull();
  });
});
