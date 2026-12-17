import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface ChangedValue {
  file: string;
  path: string;
}

export interface DiffPort {
  changedValues(): Promise<ChangedValue[]>;
}

const digestOrAttestation =
  /^spec\.components\.(frontend|bff)\.(digest|attestation)$/;

export async function checkDiffScope(diff: DiffPort): Promise<ItemResult> {
  const changes = await diff.changedValues();
  if (changes.length === 0) {
    return failed(
      "diff-scope",
      "the pull request changes no digest or attestation reference. To fix: bump the digest of a component in its release file, and its attestation reference with it",
    );
  }
  const files = [...new Set(changes.map((change) => change.file))];
  if (files.length > 1) {
    return failed(
      "diff-scope",
      `the pull request changes ${files.length} record files (${files.join(", ")}); a bump changes one record. To fix: split the change so each pull request bumps one service's release file`,
    );
  }
  const outside = changes.find(
    (change) => !digestOrAttestation.test(change.path),
  );
  if (outside !== undefined) {
    return failed(
      "diff-scope",
      `the pull request changes ${outside.path} in ${outside.file}, which is not a digest or attestation reference. To fix: revert that change; a bump changes only spec.components.<name>.digest and spec.components.<name>.attestation`,
    );
  }
  return passed("diff-scope");
}
