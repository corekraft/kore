import { expect, test, vi } from "vitest";
import {
  checkRegistryHoldsDigest,
  type RegistryPort,
} from "./bump-checklist-registry-holds-digest.js";

const reference = `10.43.0.50:5000/corekraft/leads/frontend@sha256:${"a".repeat(64)}`;

function registryHolding(holds: boolean) {
  const holdsDigest = vi.fn(async () => holds);
  const registry: RegistryPort = { holdsDigest };
  return { registry, holdsDigest };
}

test("registry-holds-digest passes when the vps registry holds the candidate digest", async () => {
  const { registry, holdsDigest } = registryHolding(true);
  expect(await checkRegistryHoldsDigest(reference, registry)).toEqual({
    item: "registry-holds-digest",
    verdict: "pass",
  });
  expect(holdsDigest).toHaveBeenCalledWith(reference);
});

test("registry-holds-digest keeps the pull request open and names the item when the vps registry does not hold the digest", async () => {
  expect(
    await checkRegistryHoldsDigest(reference, registryHolding(false).registry),
  ).toMatchObject({
    item: "registry-holds-digest",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(reference),
  });
});
