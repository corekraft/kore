import type { Environment } from "../../config/index.js";
import type { LockedImage } from "../../images/index.js";
import type { Runner } from "../../runtime/index.js";
import { attachmentDeps, runAttachmentDeployStep } from "./deploy-hook.js";
import { attachmentEnabled } from "./flag.js";
import { knownDomainsUnder } from "./known-domains.js";
import { craneReleaseFileReader } from "./release-crane.js";
import { memoryStore } from "./store.js";

export async function attachmentGate(
  root: string,
  name: string,
  environment: Pick<Environment, "name" | "features">,
  runner: Runner,
  image: LockedImage,
): Promise<void> {
  if (!attachmentEnabled(environment)) {
    return;
  }
  const knownDomains = await knownDomainsUnder(root);
  const decision = await runAttachmentDeployStep(
    name,
    environment.name,
    attachmentDeps({
      root,
      enabled: true,
      store: memoryStore(),
      releases: craneReleaseFileReader(runner, repositoryOf(image.reference)),
      digest: image.digest,
      knownDomains,
    }),
  );
  if (decision.kind === "stop") {
    throw new Error(
      `The install of ${name} in ${environment.name} did not run, and the running version stays. ${decision.reason} ${decision.nextStep}`,
    );
  }
}

function repositoryOf(reference: string): string {
  const colon = reference.lastIndexOf(":");
  const slash = reference.lastIndexOf("/");
  return colon > slash ? reference.slice(0, colon) : reference;
}
