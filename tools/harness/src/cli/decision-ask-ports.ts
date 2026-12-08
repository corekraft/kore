import {
  askOutsideProductOn,
  DecisionError,
  decisionFlagOn,
  decisionResearchFirstOn,
  type AskPorts,
  type IssueRead,
  decisionCharterMatcherOn,
  ledgerPageRecord,
  ownerPageGateOn,
  reportPageChecks,
} from "../decision/index.js";
import { IdeaRepository, issueTarget, numberedIssue } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { authoredCommentsOf } from "./authored-comments.js";
import { readIssue } from "./decision-ask-read.js";
import { pageStateReader } from "./decision-page-state.js";

async function readBrief(
  context: CommandContext,
  root: string,
  target: { readonly number: string; readonly repo: string },
): Promise<IssueRead> {
  const read = await readIssue(context.deps.runner, root, target);
  const authored = await authoredCommentsOf(
    context,
    target.repo,
    Number(target.number),
  );
  if ("error" in authored) {
    throw new DecisionError(authored.error);
  }
  return authored.value === undefined
    ? read
    : {
        body: read.body,
        comments: authored.value.map(({ url, body }) => ({ url, body })),
      };
}

function pageOf(
  context: CommandContext,
  ledger: Ledger,
): NonNullable<AskPorts["page"]> {
  const { deps } = context;
  return async (target) => {
    const number = Number(target.number);
    const page = await pageStateReader(deps.runner, target.repo)(number);
    await reportPageChecks(
      {
        stderr: (text) => deps.stderr(text),
        record: ledgerPageRecord(ledger, deps.clock.now().toISOString()),
      },
      "decision ask",
      [{ issue: number, page }],
    );
    return page;
  };
}

export function askPorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): AskPorts {
  const { deps } = context;
  return {
    env: deps.env,
    flagOn: () => decisionFlagOn(deps.fs, root),
    charterMatcherOn: () => decisionCharterMatcherOn(deps.fs, root),
    researchFirstOn: () => decisionResearchFirstOn(deps.fs, root),
    outsideProductOn: () => askOutsideProductOn(deps.fs, root),
    pageGateOn: () => ownerPageGateOn(deps.fs, root),
    page: pageOf(context, ledger),
    read: (target) => readBrief(context, root, target),
    async target(ref) {
      const record = await new IdeaRepository(deps.fs, deps.clock, root).get(
        ref,
      );
      const at = await issueTarget(deps.runner, root, record);
      return { idea: record.number, ...at };
    },
    async issue(number) {
      return numberedIssue(deps.runner, root, number);
    },
    async label({ number, repo }, label) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "edit", number, "--repo", repo, "--add-label", label],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue edit failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
    },
    async post({ number, repo }, body) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", number, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue comment failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
      return done.stdout.trim();
    },
    async record(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.routed",
        occurredAt: deps.clock.now().toISOString(),
        ...(event.idea === undefined ? {} : { idea: event.idea }),
        label: event.label,
        route: event.route,
        signal: event.signal,
        number: event.number,
        ...(event.pane === undefined ? {} : { pane: event.pane }),
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}
