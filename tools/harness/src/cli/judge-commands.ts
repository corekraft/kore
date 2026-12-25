import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { summary, type Report } from "../judge/index.js";
import {
  FAILED,
  failed,
  prNumber,
  record,
  reviewersOf,
  checkedPrecheck,
  targetOf,
  type RepositoryTarget,
} from "./judge-shared.js";
import { requireFreshBundle } from "./judge-freshness.js";
import {
  declarationCommands,
  recordDeclaration,
} from "./judge-declaration-command.js";
import { diffCommands } from "./judge-diff-command.js";
import { approveCommands } from "./judge-approve-command.js";
import { mergeCommands } from "./judge-merge-commands.js";

export { reviewCommands } from "./review-commands.js";

export { prTable as prCommands } from "./pr-table.js";

const USAGE =
  "Run `harness judge precheck <pr> [--json] [--reviewer <login>[,<login>]] [--repo <owner/name>]`.";

function outputOf(
  report: Report,
  target: RepositoryTarget,
  json: boolean,
): string {
  if (target.mode !== "app") {
    return json ? `${JSON.stringify(report)}\n` : summary(report);
  }
  return json
    ? `${JSON.stringify({ ...report, repo: target.repo })}\n`
    : `repository: ${target.repo}\n${summary(report)}`;
}

async function runPrecheck(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const root = await deps.root();
    const target = await targetOf(context);
    await requireFreshBundle(context, root, target.origin);
    const app = target.mode === "app";
    const report = await checkedPrecheck(
      context,
      root,
      target.repo,
      pr,
      await reviewersOf(context, target.repo),
      app,
    );
    deps.stdout(outputOf(report, target, json));
    await record(context, report, app);
    await recordDeclaration(context, report, app);
    return report.ok ? 0 : FAILED;
  } catch (error) {
    return failed(context, error);
  }
}

export const precheckHelp: CommandHelp = {
  purpose:
    "Reads a PR's verdict for the judge: its declared safety pattern, the pattern hints from its diff, and its CI, scan, coverage and principles-review results, each checklist item under the mode its rule sets in .claude/guardrails.yaml. It fails when no single valid pattern is declared or a check is not passing. While the verdict-carry flag is on in the local overlay, a principles-review or challenger verdict on an earlier head counts for the head when a clean merge of main carries it there, and a disagreement on any carried head holds. While the light-path flag is on in the local overlay, a light pull request's principles-review passes with no review comment, and fails only on a failed verdict on its current head. With marker-known-authors on, only a verdict from a trusted account counts, a left-out verdict is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field; with it off, a verdict from any author counts. With the judge-release-proof flag on in the local overlay, a release pull request (head release-please--branches--main) also gets the evidence release content proof: a pass marks CHANGELOG.md and .release-please-manifest.json as proven under no-behaviour-change, and a fail makes the verdict not ready under any pattern. An audit item that fails is listed and logged and never makes the verdict not ready; an enforce item that fails does. With the loop-merge-charter-guard flag on in the local overlay, once the judge-charter-review rule is in enforce, a change to a file the owner charter protects (the delivery loop improves itself inside an owner charter) is not ready until the owner approves that head with an APPROVED review or an untagged comment with the line `approve charter` that names `head <sha>`. While the rule is in audit, the charter-review item only lists such a change as audited. While the loop-self-change flag is on, a PR whose idea is a harness idea also gets the item loop-challenge, which passes on an agreeing judge challenge verdict for its head as follows: each model that wrote part of the change needs its own agreeing verdict from a challenger session on a model other than that model, and one verdict may cover several writer models; a disagreement from any challenger holds the head, also after a later agreement; the writers are the author lines in the body and the Claude trailers of every commit; an empty commit list and 250 or more commits fail closed; a non-merge commit fails closed when it has no readable Claude trailer or any Claude trailer that names no known model, and a merge commit is exempt from that check, though its trailers still count; its mode is the judge-loop-challenge row of the inventory, audit today. While the light-path flag is on in the local overlay, a PR whose declared pattern is activation, or which changes a file under the judge, also gets checks.lightChallenge, which passes on an agreeing judge challenge verdict for its head as follows: each model that wrote part of the change needs its own agreeing verdict from a challenger session on a model other than that model, and one verdict may cover several writer models; a disagreement from any challenger holds the head, also after a later agreement; the writers are the author lines in the body and the Claude trailers of every commit; an empty commit list and 250 or more commits fail closed; a non-merge commit fails closed when it has no readable Claude trailer or any Claude trailer that names no known model, and a merge commit is exempt from that check, though its trailers still count; that check holds ready: an activation or judge change with no agreeing verdict for its head is not ready, and a disagreeing verdict is not ready either. It adds no checklist item and no send-back reason. With a `No flag:` line in its body, it also runs the live run check as the checklist item `live-run`, which reads the `Live run:` comment and fails when that link is missing, names another pull request, or does not name the head commit. The item reads its mode from the judge-live-run row of the inventory, audit today, so a failure is listed and logged only; in enforce, a failure makes the verdict not ready and sends the change back with its fix text. With --repo naming another repository, it is app mode: it reads that repository's PR and names the repository in its verdict, checking only the declaration and its app checks (CI, the full run's coverage and the principles review), not the pattern against the diff; it appends nothing to the ledger. An expand-contract pull request that retires a flag from the local overlay and the catalog is a contract step only while the flag-retire-local flag is on in the local overlay at the base; then the flag must be on, activated in local, proven by its local outcome at the head, and named by a merged expand step, and each condition that fails is named in the verdict. A harness flag retires by marking its catalog entry `retired: true` and keeping its local overlay entry `true`, so an expand-contract pull request that marks it is a contract step under the same conditions.",
  when: "The judge pane runs it on a PR before approving or merging it, and again after each new push to the head, since a verdict is for one head.",
  whenNot:
    "When you need the change itself, use judge diff; when only the PR body is to be checked, use judge declaration; when you are the writer checking your own gates, use pr check.",
  flags: {
    reviewer:
      "A login, or several separated by commas, whose principles-review verdicts count; it replaces the reviewerLogins of .claude/harness.json, and without it those logins, else the repository owner's, are used; only a verdict made after the head commit counts, or, while the verdict-carry flag is on in the local overlay, one made on an earlier head that a clean merge of main carries to the head.",
    repo: "The owner/name of the repository whose PR is read, such as corekraft/undercurrent; without it, the main checkout's origin repository is read. A repository other than origin runs in app mode.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness judge precheck 942",
      shows:
        "PR 942's pattern, hints and each gate's result, with ok when every enforced gate passes",
    },
    {
      command: "harness judge precheck 942 --json",
      shows: "the same verdict as one JSON object, for a script to read",
    },
    {
      command: "harness judge precheck 5 --repo corekraft/undercurrent",
      shows:
        "PR 5 of corekraft/undercurrent's verdict in app mode, its repository named first",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the verdict passed: one valid pattern is declared and every enforced gate passes",
    },
    {
      code: 1,
      meaning:
        "the verdict did not pass, or the command was refused: a missing or invalid PR number, a --repo value that is not owner/name, a harness bundle behind origin/main, an unreadable guardrail inventory, a mode other than audit or enforce, or an unreadable harness config, or a rejected ledger event; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads GitHub and the checkout only, and appends to the shared ledger: one precheck event when the PR's verdict differs from its newest, and one guard.audit event per failing audit item at each head; for the judge-charter-review and judge-loop-challenge rules, a guard.audit for each failing result and a guard.pass for each passing one, and in enforce a guard.pass for judge-upstream-gate when the gate passes the pattern, each only when the result or the head differs from the newest one recorded for that PR and rule, so an unchanged rerun appends nothing; with --repo naming another repository (app mode), it appends nothing to the ledger; nothing on GitHub changes",
  },
  seeAlso: [
    "judge diff",
    "judge declaration",
    "judge approve",
    "judge merge",
    "judge send-back",
  ],
};

const precheckCommand: Command = {
  summary: "read a PR's verdict: its declared pattern and every gate's result",
  operand: "pr",
  options: { reviewer: "string", ...REPOSITORY_OPTIONS },
  help: precheckHelp,
  run: runPrecheck,
};

export const judgeCommands: Record<string, Command> = {
  precheck: precheckCommand,
  ...declarationCommands,
  ...diffCommands,
  ...approveCommands,
  ...mergeCommands,
};
