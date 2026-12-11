import type { CliDeps } from "../runtime/index.js";
import type { Check } from "./checks.js";
import type { Api } from "./manifest-source.js";
import { readReleasePull } from "./release-gate.js";
import { gatherReleaseFacts } from "./release-gather.js";
import { releaseProofOn } from "./release-proof-flag.js";
import { proveRelease } from "./release-proof.js";

export interface ReleaseEvidence {
  readonly check: Check;
  readonly proven: readonly string[];
}

const refused = (detail: string): ReleaseEvidence => ({
  check: { result: "fail", detail },
  proven: [],
});

export async function releaseEvidence(
  deps: CliDeps,
  github: () => Api,
  repo: string,
  pr: number,
  head: string,
): Promise<ReleaseEvidence | undefined> {
  if (!(await releaseProofOn(deps))) {
    return undefined;
  }
  const api = github();
  if (!(await readReleasePull(api, repo, pr)).release) {
    return undefined;
  }
  const facts = await gatherReleaseFacts(api, repo, pr);
  if (facts.head.sha !== head) {
    return refused(
      `the head moved from ${head} to ${facts.head.sha} during the precheck; rerun it`,
    );
  }
  const proof = proveRelease(facts);
  return proof.ok
    ? {
        check: { result: "pass", detail: proof.paths.join(", ") },
        proven: proof.paths,
      }
    : refused(`rule ${proof.rule}: ${proof.reason}`);
}
