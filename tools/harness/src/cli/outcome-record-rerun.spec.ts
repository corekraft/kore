import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  labelFor,
  parseOutcome,
  proofProvenance,
  recordOutcome,
  type Concluded,
  type ProvenancePorts,
} from "../outcome/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { senderFrom } from "../sender/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import { provenancePorts } from "./outcome-provenance.js";
import { outcomeCommands } from "./outcome-commands.js";

const repository = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  IdeaRepository: vi.fn(function () {
    return { get: repository.get };
  }),
}));
vi.mock("../outcome/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../outcome/index.js")>()),
  labelFor: vi.fn(),
  parseOutcome: vi.fn(),
  proofProvenance: vi.fn(),
  recordOutcome: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  senderFrom: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./outcome-provenance.js");

const PORTS: ProvenancePorts = {
  enabled: () => Promise.resolve(true),
  build: () => Promise.resolve("a".repeat(40)),
  wiring: () => Promise.resolve("proof-provenance on"),
};

const OUTCOME: ReturnType<typeof parseOutcome> = {
  kind: "verification",
  source: "live-run",
  result: "confirmed",
  evidence: "nightly run 1204",
  summary: "the flag ran live in the local environment",
  flag: { name: "automatic-revert", environment: "local" },
};

const ROOT = "/repo";
const CONCLUDED: Concluded = {
  idea: "0001",
  result: "confirmed",
  issue: "https://github.com/corekraft/kore/issues/300",
  published: { commented: true, labelled: true, closed: true },
};

const RERUN_FLAGS = {
  idea: "1",
  kind: "verification",
  source: "live-run",
  evidence: "nightly run 1204",
  result: "confirmed",
  summary: "the flag ran live in the local environment",
  flag: "automatic-revert",
  environment: "local",
  path: "flagged_export",
};

const STORED: LedgerEvent = {
  schema: 1,
  id: "e1",
  recordedAt: "2026-11-29T08:30:00.000Z",
  source: "github",
  kind: "outcome",
  occurredAt: "2026-11-29T08:30:00.000Z",
  idea: "0001",
  label: "outcome:confirmed",
  number: 300,
};

function repositoryHolding(record: { outcome?: string }) {
  repository.get.mockResolvedValue(record);
}

function context(options: Record<string, string>) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run: vi.fn() },
    clock: {
      now: vi.fn(() => new Date("2026-11-29T08:30:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: { KORE_ROLE: "orchestrator", KORE_AGENT: "queue-x" },
  };
  return { ctx: contextWith(deps, options), deps };
}

beforeEach(() => {
  vi.mocked(openLedger).mockResolvedValue({
    ledger: fakeLedger([], { ok: true, event: STORED }).ledger,
  });
  repositoryHolding({});
  vi.mocked(labelFor).mockImplementation((r) => `outcome:${r}`);
  vi.mocked(parseOutcome).mockReturnValue(OUTCOME);
  vi.mocked(senderFrom).mockReturnValue({ command: "outcome record" });
  vi.mocked(provenancePorts).mockReturnValue(PORTS);
  vi.mocked(proofProvenance).mockResolvedValue(undefined);
  vi.mocked(recordOutcome).mockResolvedValue(CONCLUDED);
});

describe("outcome record rerun with proof-provenance on", () => {
  it("reads the build and wiring for a first record, before the idea gets its outcome", async () => {
    const { ctx } = context(RERUN_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(proofProvenance).toHaveBeenCalledWith(
      PORTS,
      expect.anything(),
      "flagged_export",
    );
  });

  it("finishes a failed publish without the provenance read, which the first run's own idea file would refuse", async () => {
    repositoryHolding({ outcome: "confirmed" });
    const { ctx, deps } = context(RERUN_FLAGS);
    expect(await outcomeCommands.record?.run(ctx)).toBe(0);
    expect(proofProvenance).not.toHaveBeenCalled();
    expect(recordOutcome).toHaveBeenCalledWith(
      expect.anything(),
      "1",
      expect.not.objectContaining({ provenance: expect.anything() }),
    );
    expect(deps.stdout).toHaveBeenCalledWith(
      "Idea 0001 confirmed; issue closed: https://github.com/corekraft/kore/issues/300\n",
    );
  });
});
