import { describe, expect, it } from "vitest";
import { checkProcessKill } from "./guard-process-kill.js";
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
});
