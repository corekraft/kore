import { describe, expect, it, vi } from "vitest";
import pkg from "../../package.json" with { type: "json" };
import { contextWith } from "./command-support.js";
import { domains } from "./domains.js";

// Factory mocks: the table only assembles the other domains' exports, so none of
// their modules load (importing them would cost the spec its time budget).
const fakes = vi.hoisted(() => ({
  adrCommands: { adr: {} },
  guardrailCommands: { guardrail: {} },
  planActive: vi.fn(),
  planTick: vi.fn(),
  planNext: vi.fn(),
  graphCheck: vi.fn(),
  rankingAsk: vi.fn(),
  rankingRecord: vi.fn(),
  resume: vi.fn(),
  hostDomains: { hook: {}, session: {}, skill: {} },
  measurement: { measure: {} },
  records: { record: {} },
  proofRehearse: vi.fn(),
  proofSlots: vi.fn(),
}));

vi.mock("../adr/index.js", () => ({ adrCommands: fakes.adrCommands }));
vi.mock("./guardrail-commands.js", () => ({
  guardrailCliCommands: fakes.guardrailCommands,
}));
vi.mock("../plan/index.js", () => ({
  planActive: fakes.planActive,
  planNext: fakes.planNext,
  planTick: fakes.planTick,
}));
vi.mock("./plan-graph-check.js", () => ({
  graphCheckCommand: fakes.graphCheck,
}));
vi.mock("./plan-ranking-commands.js", () => ({
  rankingCommands: {
    "ranking-ask": fakes.rankingAsk,
    "ranking-record": fakes.rankingRecord,
  },
}));
vi.mock("./plan-resume.js", () => ({ resumeCommand: fakes.resume }));
vi.mock("./host.js", () => ({ hostDomains: fakes.hostDomains }));
vi.mock("./measurement.js", () => ({ measurement: fakes.measurement }));
vi.mock("./records.js", () => ({ records: fakes.records }));
vi.mock("./proof-rehearse-command.js", () => ({
  proofRehearseCommand: fakes.proofRehearse,
}));
vi.mock("./proof-slots-command.js", () => ({
  proofSlotsCommand: fakes.proofSlots,
}));

function contextOf(json: boolean) {
  const stdout = vi.fn();
  const context = contextWith({ stdout }, {}, json);
  return { context, stdout };
}

describe("domain table", () => {
  it("routes each domain to its own command table, and spreads the record and measurement domains in", () => {
    expect(domains.plan).toEqual({
      active: fakes.planActive,
      tick: fakes.planTick,
      next: fakes.planNext,
      "graph-check": fakes.graphCheck,
      "ranking-ask": fakes.rankingAsk,
      "ranking-record": fakes.rankingRecord,
      resume: fakes.resume,
    });
    expect(domains.adr).toBe(fakes.adrCommands);
    expect(domains.guardrail).toBe(fakes.guardrailCommands);
    expect(domains.hook).toBe(fakes.hostDomains.hook);
    expect(domains.session).toBe(fakes.hostDomains.session);
    expect(domains.skill).toBe(fakes.hostDomains.skill);
    expect(domains.proof).toEqual({
      rehearse: fakes.proofRehearse,
      slots: fakes.proofSlots,
    });
    expect(domains).toEqual(
      expect.objectContaining({ ...fakes.records, ...fakes.measurement }),
    );
  });

  it("prints the package version as text by default", async () => {
    const { context, stdout } = contextOf(false);
    expect(await domains.harness?.version?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(`harness ${pkg.version}\n`);
  });

  it("prints the package version as JSON under --json", async () => {
    const { context, stdout } = contextOf(true);
    await domains.harness?.version?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ version: pkg.version })}\n`,
    );
  });
});
