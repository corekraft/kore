import {
  activationOn,
  JudgeError,
  NONE,
  stagedReleaseOn,
  type PatternCheck,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { checklistModes, repoOf } from "./judge-shared.js";
import { openedBody } from "./pr-author-marker.js";
import { checkPattern, refusalOf, reportOf } from "./pr-open-pattern.js";
import { flagNamesModeOfContext } from "./pr-open-flag-mode.js";
import { referencesGate } from "./pr-open-references.js";
import { ticketGate } from "./pr-open-ticket-gate.js";

export interface GatedBodyInput {
  pattern: string;
  idea: string;
  body: string;
  issue?: number;
  patternOverride?: string;
}

export interface GatedBody {
  body: string;
  repo: string;
}

const UNCHECKED: PatternCheck = { status: "unchecked" };

const namesAnotherDiff = (context: CommandContext): boolean =>
  context.options["base"] !== undefined ||
  context.options["head"] !== undefined;

export async function gatedBody(
  context: CommandContext,
  input: GatedBodyInput,
): Promise<GatedBody> {
  const { deps } = context;
  const repo = await repoOf(context);
  if (input.issue !== undefined) {
    const warning = await ticketGate(deps.runner, await deps.root(), {
      repo,
      issue: input.issue,
      pattern: input.pattern,
      patternOverride: input.patternOverride,
      mode: (await checklistModes(context))["pattern-match"],
      activation: await activationOn(deps.fs, await bundleMainRoot(deps)),
      stagedRelease: await stagedReleaseOn(deps.fs, await bundleMainRoot(deps)),
    });
    if (warning !== undefined) {
      deps.stderr(`warning: ${warning}\n`);
    }
  }
  const check: PatternCheck = namesAnotherDiff(context)
    ? UNCHECKED
    : await checkPattern(
        context,
        await deps.root(),
        repo,
        input.pattern,
        input.body,
      );
  const refusal = refusalOf(check);
  if (refusal !== undefined) {
    if ((await checklistModes(context))["pattern-match"] === "enforce") {
      throw new JudgeError(refusal);
    }
    deps.stderr(`warning: ${refusal}\n`);
  }
  if (context.options["head"] === undefined) {
    const warnings = await referencesGate(
      deps.runner,
      await deps.root(),
      input.body,
      await flagNamesModeOfContext(context),
    );
    for (const warning of warnings) {
      deps.stderr(`warning: ${warning}\n`);
    }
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
