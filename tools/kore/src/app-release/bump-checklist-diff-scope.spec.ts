import { expect, test, vi } from "vitest";
import {
  checkDiffScope,
  type ChangedValue,
} from "./bump-checklist-diff-scope.js";

const release = "infra/environments/nonprod/services/leads.release.json";

function diffOf(changes: ChangedValue[]) {
  return { changedValues: vi.fn(async () => changes) };
}

test("diff-scope passes when the pull request changes only the digests and attestation references of one record", async () => {
  const diff = diffOf([
    { file: release, path: "spec.components.frontend.digest" },
    { file: release, path: "spec.components.frontend.attestation" },
    { file: release, path: "spec.components.bff.digest" },
  ]);
  expect(await checkDiffScope(diff)).toEqual({
    item: "diff-scope",
    verdict: "pass",
  });
});

test("diff-scope keeps the pull request open and names the item when a change touches a value other than a digest or attestation reference", async () => {
  const diff = diffOf([
    { file: release, path: "spec.components.frontend.digest" },
    { file: release, path: "spec.commit" },
  ]);
  expect(await checkDiffScope(diff)).toMatchObject({
    item: "diff-scope",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("spec.commit"),
  });
});

test("diff-scope keeps the pull request open and names the item when the pull request changes two record files", async () => {
  const other = "infra/environments/nonprod/services/shop.release.json";
  const diff = diffOf([
    { file: release, path: "spec.components.frontend.digest" },
    { file: other, path: "spec.components.frontend.digest" },
  ]);
  expect(await checkDiffScope(diff)).toMatchObject({
    item: "diff-scope",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(other),
  });
});

test("diff-scope keeps the pull request open and names the item when the pull request changes no digest", async () => {
  expect(await checkDiffScope(diffOf([]))).toMatchObject({
    item: "diff-scope",
    verdict: "fail",
    pullRequest: "open",
  });
});
