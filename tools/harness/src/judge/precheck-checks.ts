import type { CommandContext } from "../runtime/index.js";
import { carryOf, type CarryOption } from "./carry-option.js";
import {
  gatherChecks,
  type Check,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { integrationGateOn } from "./integration-check.js";
import { lightHeadsOf, withLightReview } from "./light-review.js";
import { ignoredVerdictLine, trustOf } from "./trusted-comments.js";
import { lightFields, type LightFields } from "./precheck-light.js";
import { withManifestSides, type Pattern } from "./precheck-pattern.js";
import { apiFor, readDiff } from "./pr-read.js";
import { serviceFlagBumpCheck } from "./service-flag-bump.js";

const RELEASE_FILE =
  /^infra\/environments\/[^/]+\/services\/[^/]+\.release\.json$/;

export interface GatherRead {
  context: CommandContext;
  root: string;
  repo: string;
  pr: number;
  view: PrView;
  reviewers: readonly string[];
  declaration: { pattern: Pattern; idea: string | undefined };
}

export interface Gathered extends LightFields {
  api: ReturnType<typeof apiFor>;
  files: ChangedFile[];
  base: Checks;
  carry?: CarryOption;
}

export async function gatheredOf(read: GatherRead): Promise<Gathered> {
  const { context, root, repo, pr, view, reviewers, declaration } = read;
  const diff = await readDiff(context, root, repo, pr, view);
  const carry = await carryOf(context.deps, root, view);
  const integrationOn = await integrationGateOn(context.deps.fs, root);
  const trust = await trustOf(context.deps.fs, root);
  const gathered = await gatherChecks(
    context.deps.runner,
    root,
    {
      repo,
      pr,
      carry,
      mergedResult: true,
      ...(integrationOn ? { integration: true } : {}),
      ...(trust === undefined ? {} : { trust }),
    },
    view,
    reviewers,
  );
  const api = apiFor(context, root, repo, pr, diff.local);
  const files = await withManifestSides(
    parseDiff(diff.text),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const light = await lightFields(context, root, declaration, files, diff.text);
  const heads =
    light.light === true
      ? await lightHeadsOf(
          { runner: context.deps.runner, root, repo },
          view,
          reviewers,
          carry,
          trust,
        )
      : [view.headSha];
  const left =
    light.light === true
      ? ignoredVerdictLine(view.comments, trust, pr)
      : undefined;
  if (left !== undefined) {
    context.deps.stderr(`${left}\n`);
  }
  const base = withLightReview(
    gathered,
    view,
    light.light === true,
    heads,
    trust,
  );
  const serviceFlagKey = await serviceFlagKeyOf(api, repo, view, files);
  return {
    api,
    files,
    base: serviceFlagKey === undefined ? base : { ...base, serviceFlagKey },
    carry,
    ...light,
  };
}

async function serviceFlagKeyOf(
  api: Gathered["api"],
  repo: string,
  view: PrView,
  files: readonly ChangedFile[],
): Promise<Check | undefined> {
  const releases = files.filter(
    (file) => !file.deleted && RELEASE_FILE.test(file.path),
  );
  if (releases.length === 0) {
    return undefined;
  }
  const read = { api, repo, headSha: view.headSha };
  const refusals = await Promise.all(
    releases.map((file) => refusalOf(read, file.path)),
  );
  const texts = refusals.filter((text): text is string => text !== undefined);
  return texts.length === 0
    ? { result: "pass" }
    : { result: "fail", detail: texts.join("; ") };
}

async function refusalOf(
  read: Parameters<typeof serviceFlagBumpCheck>[0],
  path: string,
): Promise<string | undefined> {
  try {
    return await serviceFlagBumpCheck(read, path);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
