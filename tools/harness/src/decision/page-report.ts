import type { Ledger } from "../ledger/index.js";
import { pageLabelOf, pageWarning, type PageCheck } from "./page-gate.js";

export const PAGE_EVENT_KIND = "decision.page-warned";

export interface PageReportPorts {
  readonly stderr: (text: string) => void;
  readonly record?: (
    issue: number,
    label: string,
  ) => Promise<
    { readonly ok: true } | { readonly ok: false; readonly message: string }
  >;
}

export function ledgerPageRecord(
  ledger: Ledger,
  now: string,
): NonNullable<PageReportPorts["record"]> {
  return async (issue, label) => {
    const written = await ledger.record({
      source: "claude",
      kind: PAGE_EVENT_KIND,
      occurredAt: now,
      number: issue,
      label,
    });
    return written.ok ? { ok: true } : { ok: false, message: written.message };
  };
}

async function warnAndRecord(
  ports: PageReportPorts,
  issue: number,
  warning: string,
  label: string,
): Promise<void> {
  ports.stderr(`${warning}\n`);
  if (ports.record === undefined) {
    return;
  }
  const written = await ports.record(issue, label);
  if (!written.ok) {
    ports.stderr(
      `The decision page event for #${issue} was not recorded: ${written.message}. The warning above still stands; fix the ledger cause. Do not rerun the command for this event.\n`,
    );
  }
}

export async function reportPageChecks(
  ports: PageReportPorts,
  command: string,
  checks: readonly PageCheck[],
): Promise<void> {
  for (const { issue, page } of checks) {
    const warning = pageWarning(issue, page, command);
    if (warning !== undefined) {
      await warnAndRecord(ports, issue, warning, pageLabelOf(page, command));
    }
  }
}

export async function reportIncompleteBriefs(
  ports: PageReportPorts,
  command: string,
  issues: readonly number[],
): Promise<void> {
  for (const issue of issues) {
    await warnAndRecord(
      ports,
      issue,
      `Warning: #${issue} is an incomplete brief with no hold label (${command}), so owner-page-gate would leave it out of the inbox block. To fix it, a researcher completes the brief.`,
      `incomplete ${command}`,
    );
  }
}
