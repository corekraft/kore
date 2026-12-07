import {
  ledgerPageRecord,
  ownerPageGateOn,
  reportPageChecks,
  type PageCheck,
  type PageStateOf,
} from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  runTriage,
  TriageError,
  type TriagePorts,
  type TriageResult,
} from "../triage/index.js";
import { openLedger } from "./ledger-commands.js";
import {
  trustedIssueComments,
  type AuthorTrust,
} from "./marker-author-reads.js";
import { pageStateReader } from "./decision-page-state.js";

const TRIAGE_COMMAND = "triage run";

export async function trustedBodies(
  context: CommandContext,
  repo: string,
  issue: number,
  trust: AuthorTrust,
): Promise<string[]> {
  const read = await trustedIssueComments(context, repo, issue, trust);
  if ("error" in read) {
    throw new TriageError(
      `gh could not read the comments on issue #${issue}, so its reject notices cannot be read: ${read.error} Check the issue on GitHub, then rerun triage run.`,
    );
  }
  return read.value.map((comment) => comment.body);
}

export async function triagePageOptions(
  context: CommandContext,
  repo: string,
  root: string,
): Promise<{ readonly page: PageStateOf; readonly pageGateOn: boolean }> {
  return {
    page: pageStateReader(context.deps.runner, repo),
    pageGateOn: await ownerPageGateOn(context.deps.fs, root),
  };
}

export async function runTriageWithPages(
  context: CommandContext,
  ports: TriagePorts,
  sender: string,
  options: Parameters<typeof runTriage>[2],
): Promise<TriageResult[]> {
  const results = await runTriage(ports, sender, options);
  await reportTriagePages(context, results);
  return results;
}

export async function reportTriagePages(
  context: CommandContext,
  results: readonly TriageResult[],
): Promise<void> {
  const checks: PageCheck[] = results.flatMap((result) =>
    result.page === undefined
      ? []
      : [{ issue: result.number, page: result.page }],
  );
  if (checks.length === 0) {
    return;
  }
  const { deps } = context;
  const opened = await openLedger(context);
  if ("error" in opened) {
    deps.stderr(`${opened.error}\n`);
  }
  await reportPageChecks(
    {
      stderr: (text) => deps.stderr(text),
      ...("error" in opened
        ? {}
        : {
            record: ledgerPageRecord(
              opened.ledger,
              deps.clock.now().toISOString(),
            ),
          }),
    },
    TRIAGE_COMMAND,
    checks,
  );
}
