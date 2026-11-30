// Fixtures for decision default's specs (plan 18, #2264; ADR 0191): the repository, the clock, the spawn
// environment, the due decision, the audit and dry-run lines, the command context, and the arrangement every
// spec starts from, every collaborator a vi.fn. Test support only; each spec mocks the modules the command imports.
import { vi } from "vitest";
import {
  decisionDefaultOn,
  decisionTwoWayCheckOn,
  defaultDecisions,
  type DueDecision,
} from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";
import { readDueDecisions, repoOf } from "./decision-default-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

export const REPO = "corekraft/kore";
export const OWNER = "corekraft-owner";
export const ROOT = "/repo";
export const NOW = new Date("2026-11-30T12:00:00.000Z");
export const ENV = { KORE_ROLE: "lead" };
export const FS = { read: "fs" };
export const RUNNER = { run: vi.fn() };
export const DRY_RUNNER = { run: "dry" };
export const LEDGER = { list: "ledger" };
export const PORT = { ledger: "port" };
export const DUE = [{ rule: { issue: 7 } }] as never as DueDecision[];

export const AUDIT_OFF =
  "decision-default-on-silence is off, so this run only audits: it posts and records what it would default, and closes and relabels nothing.\n";
export const AUDIT_CHECK_OFF =
  "decision-default-on-silence is on, but decision-two-way-check is off, so this run only audits (fail closed): it posts and records what it would default, and closes and relabels nothing.\n";
export const DRY_RUN = "Dry run: nothing written.\n";

/** The command's context: the spawn environment, the fixed clock, and the stdout and stderr mocks; options set the flags. */
export const context = (
  options: Record<string, string | boolean> = {},
  json = false,
) => {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    clock: { now: () => NOW },
    runner: RUNNER,
    fs: FS,
    env: ENV,
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
  };
  return { ctx: contextWith(deps, options, json), deps };
};

export const command = () => decisionDefaultCommands["default"];

/** Everything the command printed to stdout, in order, as one text. */
export const printed = (deps: { stdout: { mock: { calls: [string][] } } }) =>
  deps.stdout.mock.calls.map(([text]) => text).join("");

/** The happy path every spec starts from: a readable ledger, a repository and owner, both flags off, one due decision. */
export function arrangeDefaults(): void {
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(repoOf).mockResolvedValue({ value: REPO });
  vi.mocked(decisionDefaultOn).mockResolvedValue(false);
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(readDueDecisions).mockResolvedValue({
    value: { due: DUE, skipped: [] },
  });
  vi.mocked(ledgerPortOf).mockReturnValue(PORT as never);
  vi.mocked(dryRunnerOf).mockReturnValue(DRY_RUNNER as never);
  vi.mocked(defaultDecisions).mockResolvedValue([]);
}
