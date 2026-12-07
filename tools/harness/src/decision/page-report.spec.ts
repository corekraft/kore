import { describe, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { PageCheck } from "./page-gate.js";
import {
  ledgerPageRecord,
  reportIncompleteBriefs,
  reportPageChecks,
  type PageReportPorts,
} from "./page-report.js";

vi.mock("./page-gate.js", () => ({
  pageLabelOf: (page: { state: string }, command: string) =>
    `${page.state} ${command}`,
  pageWarning: (issue: number, page: { state: string }, command: string) =>
    page.state === "current"
      ? undefined
      : `Warning: the decision page for #${issue} is ${page.state} (${command}). Run \`harness decision page publish\` for #${issue}.`,
}));

const COMMAND = "decision inbox";
const CURRENT: PageCheck = { issue: 3001, page: { state: "current" } };
const STALE: PageCheck = { issue: 3002, page: { state: "stale" } };
const MISSING: PageCheck = { issue: 3003, page: { state: "missing" } };

function ports(record?: PageReportPorts["record"]) {
  const stderr = vi.fn((_text: string): void => undefined);
  return {
    stderr,
    ...(record === undefined ? {} : { record }),
  };
}

describe("the warning for each decision page that is not current", () => {
  it("prints one warning per page that is not current, on stderr", async () => {
    const reported = ports(async () => ({ ok: true }));
    await reportPageChecks(reported, COMMAND, [CURRENT, STALE, MISSING]);
    expect(reported.stderr).toHaveBeenCalledTimes(2);
    expect(reported.stderr.mock.calls[0]?.[0]).toContain("#3002");
    expect(reported.stderr.mock.calls[1]?.[0]).toContain("#3003");
  });

  it("prints nothing when every page is current", async () => {
    const reported = ports(async () => ({ ok: true }));
    await reportPageChecks(reported, COMMAND, [CURRENT]);
    expect(reported.stderr).not.toHaveBeenCalled();
  });
});

describe("the ledger event for each decision page that is not current", () => {
  it("records one event per page that is not current, with the issue and the state and command as its label", async () => {
    const record = vi.fn(async () => ({ ok: true as const }));
    await reportPageChecks(ports(record), COMMAND, [CURRENT, STALE, MISSING]);
    expect(record.mock.calls).toEqual([
      [3002, "stale decision inbox"],
      [3003, "missing decision inbox"],
    ]);
  });

  it("records nothing when no port to record is given, as in a dry run", async () => {
    const reported = ports();
    await reportPageChecks(reported, COMMAND, [STALE]);
    expect(reported.stderr).toHaveBeenCalledTimes(1);
  });

  it("names a failed ledger write on stderr and goes on, so the command's exit is unchanged", async () => {
    const reported = ports(async () => ({
      ok: false as const,
      message: "ledger is locked",
    }));
    await expect(
      reportPageChecks(reported, COMMAND, [STALE]),
    ).resolves.toBeUndefined();
    expect(reported.stderr).toHaveBeenLastCalledWith(
      expect.stringContaining("ledger is locked"),
    );
  });
});

describe("the ledger record of a decision page event", () => {
  it("writes a decision.page-warned event from claude, with its time, issue and label", async () => {
    const record = vi.fn(async () => ({ ok: true as const, event: {} }));
    const ledger = { record } as unknown as Ledger;
    const write = ledgerPageRecord(ledger, "2026-12-07T10:00:00.000Z");
    await write(3002, "stale decision inbox");
    expect(record).toHaveBeenCalledWith({
      source: "claude",
      kind: "decision.page-warned",
      occurredAt: "2026-12-07T10:00:00.000Z",
      number: 3002,
      label: "stale decision inbox",
    });
  });
});

describe("the warning for each incomplete brief the page gate would withhold", () => {
  it("prints one warning per brief that names it and the fix, and records one event for each", async () => {
    const record = vi.fn(async () => ({ ok: true as const }));
    const reported = ports(record);

    await reportIncompleteBriefs(reported, COMMAND, [3010, 3011]);

    expect(reported.stderr.mock.calls.map(([text]) => text)).toEqual([
      "Warning: #3010 is an incomplete brief with no hold label (decision inbox), so owner-page-gate would leave it out of the inbox block. To fix it, a researcher completes the brief.\n",
      "Warning: #3011 is an incomplete brief with no hold label (decision inbox), so owner-page-gate would leave it out of the inbox block. To fix it, a researcher completes the brief.\n",
    ]);
    expect(record.mock.calls).toEqual([
      [3010, "incomplete decision inbox"],
      [3011, "incomplete decision inbox"],
    ]);
  });

  it("records nothing with no port to record, as in a dry run", async () => {
    const reported = ports();
    await reportIncompleteBriefs(reported, COMMAND, [3010]);
    expect(reported.stderr).toHaveBeenCalledTimes(1);
  });

  it("names a failed ledger write on stderr and goes on", async () => {
    const reported = ports(async () => ({
      ok: false as const,
      message: "ledger is locked",
    }));
    await expect(
      reportIncompleteBriefs(reported, COMMAND, [3010]),
    ).resolves.toBeUndefined();
    expect(reported.stderr).toHaveBeenLastCalledWith(
      expect.stringContaining("ledger is locked"),
    );
  });
});
