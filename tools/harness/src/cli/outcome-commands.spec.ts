import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaRepository } from "../idea/index.js";
import {
  parseOutcome,
  proofProvenance,
  recordOutcome,
} from "../outcome/index.js";
import { contextWith } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import { outcomeCommands } from "./outcome-commands.js";
import {
  CONCLUDED,
  RECORD_FLAGS,
  ROOT,
  STORED,
  context,
  fakeDeps,
  parsedOutcome,
  resetOutcomeDefaults,
  withLedger,
} from "./outcome-commands-support.js";
import { provenancePorts } from "./outcome-provenance.js";

vi.mock("../idea/index.js", () => ({
  IdeaError: class extends Error {},
  IdeaRepository: vi.fn(function () {
    return { get: () => Promise.resolve({}) };
  }),
}));
vi.mock("../outcome/index.js", () => ({
  labelFor: vi.fn(),
  parseOutcome: vi.fn(),
  proofProvenance: vi.fn(),
  recordOutcome: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenancePorts: vi.fn() }));
vi.mock("./authored-comments.js", () => ({
  MARKER_AUTHORS_HELP: "help text",
  authoredCommentsOf: vi.fn(),
}));

beforeEach(resetOutcomeDefaults);

describe("outcome record", () => {
  it("parses the flags, records the outcome, and reports the issue it closed", async () => {
    const { ctx, deps } = context(RECORD_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(parseOutcome).toHaveBeenCalledWith({
      kind: "experiment",
      source: "comparison",
      result: "confirmed",
      evidence: "kore local up p50 41s before, 29s after",
      summary: "Up time fell from 41s to 29s.",
    });
    expect(IdeaRepository).toHaveBeenCalledWith(deps.fs, deps.clock, ROOT);
    expect(recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        runner: deps.runner,
        clock: deps.clock,
        root: ROOT,
        sender: {
          command: "outcome record",
          session: { role: "orchestrator", name: "queue-x" },
        },
      }),
      "1",
      parsedOutcome(),
    );
    expect(deps.stdout).toHaveBeenCalledWith(
      "Idea 0001 confirmed; issue closed: https://github.com/corekraft/kore/issues/300\n",
    );
  });

  it("passes --lock and --charts to the outcome parser", async () => {
    const { ctx } = context({
      ...RECORD_FLAGS,
      lock: "main",
      charts: "cilium=1.0.0@sha256:a",
    });
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(parseOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        lock: "main",
        charts: "cilium=1.0.0@sha256:a",
      }),
    );
  });

  it("passes --run to the outcome parser, and declares it as a string option", async () => {
    const { ctx } = context({ ...RECORD_FLAGS, run: "run-2026-12-10" });
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(parseOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ run: "run-2026-12-10" }),
    );
    expect(outcomeCommands.record?.options?.["run"]).toBe("string");
  });

  it("logs one ledger event for the idea, labelled by its result and numbered by its issue", async () => {
    const ledger = withLedger();
    const { ctx } = context(RECORD_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(ledger.list).toHaveBeenCalledWith({ idea: "0001", kind: "outcome" });
    expect(ledger.write).toHaveBeenCalledWith({
      source: "github",
      kind: "outcome",
      occurredAt: "2026-11-14T08:30:00.000Z",
      idea: "0001",
      label: "outcome:confirmed",
      number: 300,
    });
  });
});

describe("outcome record proof provenance", () => {
  it("checks --path against the proof's provenance, with the ports the checkout gives", async () => {
    const ports = { enabled: vi.fn(), build: vi.fn(), wiring: vi.fn() };
    vi.mocked(provenancePorts).mockReturnValue(ports);
    const { ctx, deps } = context({ ...RECORD_FLAGS, path: "flagged_export" });
    await outcomeCommands.record?.run(ctx);
    expect(provenancePorts).toHaveBeenCalledWith(deps.fs, deps.runner, ROOT);
    expect(proofProvenance).toHaveBeenCalledWith(
      ports,
      parsedOutcome(),
      "flagged_export",
    );
  });

  it("records the outcome with the provenance the check returns", async () => {
    const provenance = {
      build: "a".repeat(40),
      wiring: `proof-provenance on; features sha256:${"b".repeat(64)}`,
      path: "flagged_export",
    };
    vi.mocked(proofProvenance).mockResolvedValue(provenance);
    const { ctx } = context({ ...RECORD_FLAGS, path: "flagged_export" });
    await outcomeCommands.record?.run(ctx);
    expect(recordOutcome).toHaveBeenCalledWith(expect.anything(), "1", {
      ...parsedOutcome(),
      provenance,
    });
  });
});

describe("outcome record output and ledger", () => {
  it("prints the concluded outcome as one JSON line with --json", async () => {
    const { ctx, deps } = context(RECORD_FLAGS, true);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(`${JSON.stringify(CONCLUDED)}\n`);
  });

  it("names the follow-up idea in the text output when the outcome has one", async () => {
    const { ctx, deps } = context(RECORD_FLAGS);
    vi.mocked(recordOutcome).mockResolvedValue({
      ...CONCLUDED,
      result: "refuted",
      followUp: "docs/ideas/0002-follow-up-0001-cache-the-probe-results.md",
    });
    await outcomeCommands.record?.run(ctx);
    expect(deps.stdout).toHaveBeenCalledWith(
      "Idea 0001 refuted; issue closed: https://github.com/corekraft/kore/issues/300\nFollow-up idea: docs/ideas/0002-follow-up-0001-cache-the-probe-results.md\n",
    );
  });

  it("does not log a second ledger event when the idea already has one", async () => {
    const ledger = withLedger([STORED]);
    const { ctx } = context(RECORD_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(ledger.write).not.toHaveBeenCalled();
  });

  it("fails after publishing when the ledger rejects the event, naming how to repair it", async () => {
    withLedger([], { ok: false, field: "label", message: "disk full." });
    const { ctx, deps } = context(RECORD_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "The outcome was published, but its ledger event was rejected: disk full. Fix the ledger, then rerun `harness outcome record --idea 0001` with the same flags to record the event.\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });
});

describe("outcome record names its sender on the comment", () => {
  it("refuses before the ledger opens when the environment cannot name the sender", async () => {
    const deps = fakeDeps();
    const ctx = contextWith(
      { ...deps, env: { KORE_ROLE: "orchestrator" } },
      RECORD_FLAGS,
    );
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(openLedger).not.toHaveBeenCalled();
    expect(recordOutcome).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith(
      'KORE_ROLE is "orchestrator" but KORE_AGENT is not set, so the sender line cannot name the session. Spawn the session with `harness session spawn`, which sets both, then rerun.\n',
    );
  });

  it("names outcome record as the command, on a rerun too", async () => {
    const { ctx } = context(RECORD_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        sender: {
          command: "outcome record",
          session: { role: "orchestrator", name: "queue-x" },
        },
      }),
      "1",
      expect.anything(),
    );
  });
});
