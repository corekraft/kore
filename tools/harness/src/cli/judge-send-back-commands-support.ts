import { vi } from "vitest";
import { readPr, sendBackBody } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { fakeLedger } from "./command-support.js";
import { contextOf, prView, REPO } from "./judge-command-support.js";
import { failed, openJudgeLedger, prNumber, repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { readTextOption } from "./text-option.js";

export const CATEGORIES =
  "declaration, pattern-mismatch, failed-check, conflict, missing-proof, rule-break, scope, wrong-statement, other";
export const USAGE =
  'Run `harness judge send-back <pr> [--json] --reason "<why>" --category <category> [--repo <owner/name>]`.';
export const UNDERCURRENT = "corekraft/undercurrent";
export const LOGGED_AT = "2026-01-02T03:04:05.000Z";

interface Setup {
  options?: Record<string, string | boolean>;
  listed?: Parameters<typeof fakeLedger>[0];
  record?: Parameters<typeof fakeLedger>[1];
  app?: boolean;
  json?: boolean;
}

export function sendBackOf({
  options = { reason: "too slow", category: "failed-check" },
  listed = [],
  record,
  app = false,
  json = false,
}: Setup = {}) {
  const { context, run, stdout } = contextOf("42", options, json);
  const ledger = fakeLedger(listed, record);
  const named = typeof options["repo"] === "string" ? options["repo"] : REPO;
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(named);
  vi.mocked(appModeOf).mockResolvedValue(app);
  vi.mocked(openJudgeLedger).mockResolvedValue(ledger.ledger);
  vi.mocked(readPr).mockResolvedValue(prView({ headSha: "abcdef1234" }));
  vi.mocked(readTextOption).mockResolvedValue({ text: "too slow" });
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
  vi.mocked(failed).mockReturnValue(1);
  return { context, run, stdout, write: ledger.write };
}

export function refusalOf(): string {
  const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
  return (error as Error).message;
}
