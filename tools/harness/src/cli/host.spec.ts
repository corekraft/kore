import { describe, expect, it, vi } from "vitest";
import { hostDomains } from "./host.js";

const fakes = vi.hoisted(() => ({
  built: [] as unknown[],
  factoryShare: { share: null },
  host: { accept: {} },
  hook: { guard: {} },
  panes: { stop: {}, restart: {} },
  session: { spawn: {}, wait: {} },
  skill: { audit: {} },
  secret: { scan: {} },
  ste: { check: {} },
  triage: { run: {} },
}));

vi.mock("../goal/index.js", () => ({ factoryShare: fakes.factoryShare }));
vi.mock("../hook/index.js", () => ({ hook: fakes.hook }));
vi.mock("./host-commands.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./host-commands.js")>()),
  hostCommands: fakes.host,
}));
vi.mock("../session/index.js", () => ({
  panes: fakes.panes,
  sessionCommands: (shareOf: unknown) => {
    fakes.built.push(shareOf);
    return fakes.session;
  },
}));
vi.mock("../skill/index.js", () => ({ skill: fakes.skill }));
vi.mock("./ste-commands.js", () => ({ steCommands: fakes.ste }));
vi.mock("./secret-commands.js", () => ({ secretCommands: fakes.secret }));
vi.mock("./triage-commands.js", () => ({ triageCommands: fakes.triage }));

describe("host domains", () => {
  it("maps the hook, panes, session, skill, ste and triage domains to their own command tables", () => {
    expect(Object.keys(hostDomains)).toEqual([
      "hook",
      "host",
      "panes",
      "session",
      "skill",
      "triage",
      "secret",
      "ste",
    ]);
    expect(hostDomains["host"]).toBe(fakes.host);
    expect(hostDomains["triage"]).toBe(fakes.triage);
    expect(hostDomains["hook"]).toBe(fakes.hook);
    expect(hostDomains["panes"]).toBe(fakes.panes);
    expect(hostDomains["skill"]).toBe(fakes.skill);
    expect(hostDomains["ste"]).toBe(fakes.ste);
  });

  it("builds the session table from the session barrel, wraps spawn with the ticket gate, and keeps the other commands", () => {
    expect(fakes.built).toStrictEqual([fakes.factoryShare]);
    expect(hostDomains["session"]).not.toBe(fakes.session);
    expect(hostDomains["session"]?.["spawn"]).not.toBe(fakes.session["spawn"]);
    expect(hostDomains["session"]?.["wait"]).toBe(fakes.session["wait"]);
  });
});
