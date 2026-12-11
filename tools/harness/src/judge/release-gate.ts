import type { CommandContext } from "../runtime/index.js";
import { job } from "./checks.js";
import type { Api } from "./manifest-source.js";
import { readPr } from "./pr-read.js";
import { gatherReleaseFacts } from "./release-gather.js";
import { RELEASE_BRANCH } from "./release-origin.js";
import { proveRelease, type ReleaseProof } from "./release-proof.js";

export const RELEASE_LABEL = "autorelease: pending";
const RELEASE_CHECKS = ["check", "scan", "integration"];

export interface ReleasePull {
  readonly release: boolean;
  readonly merged: boolean;
  readonly labels: readonly string[];
}

interface Read {
  readonly headRef: string;
  readonly headRepo: string | null;
  readonly merged: boolean;
  readonly labels: readonly string[];
}

export async function readReleasePull(
  api: Api,
  repo: string,
  pr: number,
): Promise<ReleasePull> {
  const { headRef, headRepo, merged, labels } = JSON.parse(
    await api([
      "api",
      `repos/${repo}/pulls/${pr}`,
      "--jq",
      "{headRef:.head.ref,headRepo:.head.repo.full_name,merged,labels:[.labels[].name]}",
    ]),
  ) as Read;
  return {
    release: headRef === RELEASE_BRANCH && headRepo === repo,
    merged,
    labels,
  };
}

export async function releaseCheckGaps(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  head: string,
): Promise<string[]> {
  const view = await readPr(
    context,
    root,
    repo,
    pr,
    `harness judge merge ${pr}`,
  );
  if (view.headSha !== head) {
    return [`the head moved to ${view.headSha}`];
  }
  return RELEASE_CHECKS.flatMap((name) => {
    const { result, detail } = job(view, name);
    return result === "pass" ? [] : [detail ?? `${name}: ${result}`];
  });
}

export async function releaseContentProof(
  api: Api,
  repo: string,
  pr: number,
): Promise<ReleaseProof> {
  return proveRelease(await gatherReleaseFacts(api, repo, pr));
}
