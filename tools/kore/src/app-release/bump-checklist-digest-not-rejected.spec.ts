import { expect, test, vi } from "vitest";
import { checkDigestNotRejected } from "./bump-checklist-digest-not-rejected.js";

const rejectedDigest = `sha256:${"e".repeat(64)}`;
const candidateDigest = `sha256:${"f".repeat(64)}`;

function rejectedListOf(digests: string[]) {
  return { rejectedDigests: vi.fn(async () => digests) };
}

test("digest-not-rejected passes when no candidate digest is on the rejected list of its service", async () => {
  const rejected = rejectedListOf([rejectedDigest]);
  expect(
    await checkDigestNotRejected(
      { service: "leads", digests: [candidateDigest] },
      rejected,
    ),
  ).toEqual({ item: "digest-not-rejected", verdict: "pass" });
  expect(rejected.rejectedDigests).toHaveBeenCalledWith("leads");
});

test("digest-not-rejected keeps the pull request open and names the rejected digest", async () => {
  expect(
    await checkDigestNotRejected(
      { service: "leads", digests: [candidateDigest, rejectedDigest] },
      rejectedListOf([rejectedDigest]),
    ),
  ).toMatchObject({
    item: "digest-not-rejected",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(rejectedDigest),
  });
});
