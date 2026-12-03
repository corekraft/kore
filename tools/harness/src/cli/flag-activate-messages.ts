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
