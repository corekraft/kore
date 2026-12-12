import { MEASUREMENT_PROOF } from "../flag/index.js";
import type { Proof, ProofSource } from "../flag/index.js";

export function noOutcomeMessage(
  flag: string,
  environment: string,
  overlay: { path: string; production?: boolean },
  clearance = false,
  provenance = false,
): string {
  const path = provenance ? " --path <flagged path>" : "";
  const record = `harness outcome record --idea <number> --kind verification --source live-run --result confirmed --flag ${flag} --environment ${environment} --evidence <run> --summary <text>${path}`;
  const cleared = clearance
    ? ` A release-gate clearance of local proof counts too: once local proof of ${flag} is recorded, run \`harness outcome record --idea <number> --kind verification --source release-gate-clearance --result confirmed --flag ${flag} --environment local --evidence <run> --summary <text>\`.`
    : "";
  if (overlay.production) {
    return `No verification outcome records a live run of ${flag} in ${environment}, so ${overlay.path} is unchanged. Prove it live, then run \`${record}\`.${cleared}`;
  }
  return `No verification outcome records a live run or an owner waiver of ${flag} in ${environment}, so ${overlay.path} is unchanged. Prove it live, then run \`${record}\`. Or, when the owner has waived the live run in a GitHub comment, use \`--source owner-waiver --evidence <comment url>\`.${cleared}`;
}

const BASIS: Record<ProofSource, string> = {
  "live-run": "",
  "owner-waiver": " under an owner waiver, not a live run",
  "release-gate-clearance":
    " under a release-gate clearance of local proof, not a live run",
  "nonprod-clearance":
    " under a green live run on nonprod that clears it for prod, not a live run in prod",
};

export function activationReport(
  flag: string,
  environment: string,
  proof: Proof | undefined,
  refused: string[],
  json: boolean,
): string {
  if (proof === undefined) {
    return json
      ? `${JSON.stringify({ flag, environment, source: MEASUREMENT_PROOF })}\n`
      : `Flag ${flag} is on in ${environment} for measurement, with no verification outcome yet; proof: ${MEASUREMENT_PROOF}\n`;
  }
  if (json) {
    const found = { flag, environment, idea: proof.idea, proof: proof.path };
    return `${JSON.stringify({ ...found, source: proof.source, ...(refused.length === 0 ? {} : { refused }) })}\n`;
  }
  const warnings = refused.map(
    (reason) =>
      `warning: a live run of ${flag} in ${environment} was refused, ${reason}\n`,
  );
  return `${warnings.join("")}Flag ${flag} is on in ${environment}${BASIS[proof.source]}; proof: ${proof.path}\n`;
}
