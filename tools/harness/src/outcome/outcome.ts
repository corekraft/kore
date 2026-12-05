import { IdeaError, outcomeSection, issueTarget } from "../idea/index.js";
import type { IdeaRecord, IdeaRepository } from "../idea/index.js";
import type { Clock, Runner } from "../runtime/index.js";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  formatSender,
  type Sender,
} from "../sender/index.js";
import {
  RESULTS,
  followUpOf,
  markerFor,
  renderSection,
  type Outcome,
  type Result,
} from "./model.js";
import { publishOutcome, type Published } from "./publish.js";

export interface Concluded {
  idea: string;
  result: Result;
  issue: string;
  followUp?: string;
  published: Published;
}

export interface Context {
  repo: IdeaRepository;
  runner: Runner;
  clock: Clock;
  root: string;
  sender: Sender;
  authored?: (
    repo: string,
    issue: number,
  ) => Promise<readonly string[] | undefined>;
}

async function finish(
  ctx: Context,
  record: IdeaRecord,
  result: Result,
  target: { number: string; repo: string },
): Promise<Concluded> {
  let followUp: string | undefined;
  if (result !== "confirmed") {
    const next = followUpOf(record, result);
    followUp = (await ctx.repo.create(next.slug, next.idea)).record.path;
  }
  const section = outcomeSection(await ctx.repo.source(record)) ?? "";
  const comment = [
    markerFor(record),
    section,
    ...(followUp === undefined ? [] : [`Follow-up idea: ${followUp}`]),
  ].join("\n\n");
  const published = await publishOutcome(
    ctx.runner,
    ctx.root,
    target,
    {
      idea: record.number,
      result,
      marker: markerFor(record),
      comment: `${formatSender(ctx.sender)}\n${comment}\n`,
    },
    ...(ctx.authored === undefined ? [] : [ctx.authored]),
  );
  return {
    idea: record.number,
    result,
    issue: `https://github.com/${target.repo}/issues/${target.number}`,
    ...(followUp === undefined ? {} : { followUp }),
    published,
  };
}

export async function recordOutcome(
  ctx: Context,
  ref: string,
  outcome: Outcome,
): Promise<Concluded> {
  const record = await ctx.repo.get(ref);
  if (record.outcome !== undefined) {
    return await resume(ctx, record, outcome.result);
  }
  const target = await issueTarget(ctx.runner, ctx.root, record);
  const date = ctx.clock.now().toISOString().slice(0, 10);
  const section = renderSection(outcome, date);
  if (carriesApproval(section)) {
    throw new IdeaError(APPROVAL_REFUSAL);
  }
  await ctx.repo.recordOutcome(record, outcome.result, section);
  return await finish(ctx, record, outcome.result, target);
}

async function resume(
  ctx: Context,
  record: IdeaRecord,
  requested: Result,
): Promise<Concluded> {
  const recorded = record.outcome;
  const result = RESULTS.find((r) => r === recorded);
  if (
    result === undefined ||
    outcomeSection(await ctx.repo.source(record)) === undefined
  ) {
    throw new IdeaError(
      `${record.path} has an outcome line "${recorded}" that the outcome tool did not write (it needs one of ${RESULTS.join(", ")} and an ## Outcome section). Remove it and run \`harness outcome record --idea ${record.number}\`.`,
    );
  }
  if (result !== requested) {
    throw new IdeaError(
      `${record.path} already has an outcome (${result}), not ${requested}; an outcome is recorded once. To finish publishing it, rerun \`harness outcome record --idea ${record.number}\` with --result ${result}.`,
    );
  }
  const target = await issueTarget(ctx.runner, ctx.root, record);
  return await finish(ctx, record, result, target);
}
