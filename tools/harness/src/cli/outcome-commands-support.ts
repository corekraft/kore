import { vi } from "vitest";
import {
  labelFor,
  parseOutcome,
  proofProvenance,
  recordOutcome,
  type Concluded,
} from "../outcome/index.js";
import type { LedgerEvent, RecordResult } from "../ledger/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";

export const ROOT = "/repo";
export const CONCLUDED: Concluded = {
  idea: "0001",
  result: "confirmed",
  issue: "https://github.com/corekraft/kore/issues/300",
  published: { commented: true, labelled: true, closed: true },
};

export function parsedOutcome(): ReturnType<typeof parseOutcome> {
  return {
    kind: "experiment",
    source: "comparison",
    result: "confirmed",
    evidence: "kore local up p50 41s before, 29s after",
    summary: "Up time fell from 41s to 29s.",
  };
}

export function fakeDeps() {
  return {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run: vi.fn() },
    clock: {
      now: vi.fn(() => new Date("2026-11-14T08:30:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: { KORE_ROLE: "orchestrator", KORE_AGENT: "queue-x" },
  };
}

export function context(
  options: Record<string, string | boolean>,
  json = false,
) {
  const deps = fakeDeps();
  return { ctx: contextWith(deps, options, json), deps };
}

export function withLedger(
  listed: Partial<LedgerEvent>[] = [],
  record: RecordResult = { ok: true, event: STORED },
) {
  const ledger = fakeLedger(listed, record);
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
  return ledger;
}

export const RECORD_FLAGS = {
  idea: "1",
  kind: "experiment",
  source: "comparison",
  evidence: "kore local up p50 41s before, 29s after",
  result: "confirmed",
  summary: "Up time fell from 41s to 29s.",
};

export const STORED: LedgerEvent = {
  schema: 1,
  id: "e1",
  recordedAt: "2026-11-14T08:30:00.000Z",
  source: "github",
  kind: "outcome",
  occurredAt: "2026-11-14T08:30:00.000Z",
  idea: "0001",
  label: "outcome:confirmed",
  number: 300,
};

export function resetOutcomeDefaults() {
  withLedger();
  vi.mocked(labelFor).mockImplementation((r) => `outcome:${r}`);
  vi.mocked(parseOutcome).mockReturnValue(parsedOutcome());
  vi.mocked(proofProvenance).mockResolvedValue(undefined);
  vi.mocked(recordOutcome).mockResolvedValue(CONCLUDED);
}
