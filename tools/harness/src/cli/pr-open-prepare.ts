import { JudgeError, NONE } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { openedBody } from "./pr-author-marker.js";
import { checkPattern, refusalOf, reportOf } from "./pr-open-pattern.js";

export interface GatedBodyInput {
  pattern: string;
  idea: string;
  body: string;
}

export interface GatedBody {
  body: string;
  repo: string;
}

export async function gatedBody(
  context: CommandContext,
  input: GatedBodyInput,
): Promise<GatedBody> {
  const { deps } = context;
  const repo = await repoOf(context);
  const check = await checkPattern(
    context,
    await deps.root(),
    repo,
    input.pattern,
  );
  const refusal = refusalOf(check);
  if (refusal !== undefined) {
    throw new JudgeError(refusal);
  }
  if (context.options["dry-run"] === true) {
    deps.stderr(reportOf(check, input.pattern));
  }
  const body = await openedBody(
    context,
    input.body,
    input.idea === NONE ? undefined : input.idea,
  );
  return { body, repo };
}
