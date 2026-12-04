import { describe, expect, it, vi } from "vitest";
import { hostDomains } from "./host.js";

const fakes = vi.hoisted(() => ({
  hook: { guard: {} },
  panes: { stop: {}, restart: {} },
  session: { spawn: {} },
  skill: { audit: {} },
  triage: { run: {} },
}));

vi.mock("../hook/index.js", () => ({ hook: fakes.hook }));
vi.mock("../session/index.js", () => ({
  panes: fakes.panes,
  session: fakes.session,
}));
vi.mock("../skill/index.js", () => ({ skill: fakes.skill }));
vi.mock("./triage-commands.js", () => ({ triageCommands: fakes.triage }));

describe("host domains", () => {
  it("maps the hook, panes, session, skill and triage domains to their own command tables", () => {
    expect(Object.keys(hostDomains)).toEqual([
      "hook",
      "panes",
      "session",
      "skill",
      "triage",
    ]);
    expect(hostDomains["triage"]).toBe(fakes.triage);
    expect(hostDomains["hook"]).toBe(fakes.hook);
    expect(hostDomains["panes"]).toBe(fakes.panes);
    expect(hostDomains["skill"]).toBe(fakes.skill);
  });

  it("adds no command to the session domain: its table is the session barrel's own", () => {
    expect(hostDomains["session"]).toBe(fakes.session);
    expect(hostDomains["session"]).not.toHaveProperty("prompt-size");
  });
});
