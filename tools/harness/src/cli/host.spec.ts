import { describe, expect, it, vi } from "vitest";
import { hostDomains } from "./host.js";

const fakes = vi.hoisted(() => ({
  hook: { guard: {} },
  panes: { stop: {}, restart: {} },
  session: { spawn: {} },
  skill: { audit: {} },
}));

vi.mock("../hook/index.js", () => ({ hook: fakes.hook }));
vi.mock("../session/index.js", () => ({
  panes: fakes.panes,
  session: fakes.session,
}));
vi.mock("../skill/index.js", () => ({ skill: fakes.skill }));

describe("host domains", () => {
  it("maps the hook, panes, session and skill domains to their own command tables", () => {
    expect(Object.keys(hostDomains)).toEqual([
      "hook",
      "panes",
      "session",
      "skill",
    ]);
    expect(hostDomains["hook"]).toBe(fakes.hook);
    expect(hostDomains["panes"]).toBe(fakes.panes);
    expect(hostDomains["skill"]).toBe(fakes.skill);
  });

  it("adds no command to the session domain: its table is the session barrel's own", () => {
    expect(hostDomains["session"]).toBe(fakes.session);
    expect(hostDomains["session"]).not.toHaveProperty("prompt-size");
  });
});
