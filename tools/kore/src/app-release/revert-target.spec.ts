import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { checkRevertTarget, revertTargetOn } from "./revert-target.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const service = "leads";
const digest = `sha256:${"a".repeat(64)}`;
const otherDigest = `sha256:${"b".repeat(64)}`;

function portsOf(lists: {
  ranOnVps: string[];
  verified: string[];
  rejected: string[];
}) {
  return {
    ranOnVps: { ranOnVpsDigests: vi.fn(async () => lists.ranOnVps) },
    verified: { verifiedDigests: vi.fn(async () => lists.verified) },
    rejected: { rejectedDigests: vi.fn(async () => lists.rejected) },
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("a revert target that ran on vps, is verified and is not rejected passes", async () => {
  const ports = portsOf({
    ranOnVps: [otherDigest, digest],
    verified: [digest],
    rejected: [otherDigest],
  });
  expect(await checkRevertTarget({ service, digest }, ports)).toEqual({
    item: "revert-target",
    verdict: "pass",
  });
  expect(ports.ranOnVps.ranOnVpsDigests).toHaveBeenCalledWith(service);
  expect(ports.verified.verifiedDigests).toHaveBeenCalledWith(service);
  expect(ports.rejected.rejectedDigests).toHaveBeenCalledWith(service);
});

test("a revert target that never ran on vps is refused, and the reason says never deployed and names the digest", async () => {
  const ports = portsOf({
    ranOnVps: [otherDigest],
    verified: [digest],
    rejected: [],
  });
  expect(await checkRevertTarget({ service, digest }, ports)).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringMatching(
      new RegExp(`${digest} of ${service} never deployed.*To fix:`),
    ),
  });
});

test("a revert target the platform did not verify is refused, and the reason says not verified and names the digest", async () => {
  const ports = portsOf({
    ranOnVps: [digest],
    verified: [otherDigest],
    rejected: [],
  });
  expect(await checkRevertTarget({ service, digest }, ports)).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringMatching(
      new RegExp(`${digest} of ${service} was not verified.*To fix:`),
    ),
  });
});

test("a revert target on the rejected list is refused, and the reason says rejected and names the digest", async () => {
  const ports = portsOf({
    ranOnVps: [digest],
    verified: [digest],
    rejected: [digest],
  });
  expect(await checkRevertTarget({ service, digest }, ports)).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringMatching(
      new RegExp(`${digest} of ${service} is rejected.*To fix:`),
    ),
  });
});

test("a revert target is refused, and the item named, when a port fails to answer", async () => {
  const ports = portsOf({
    ranOnVps: [digest],
    verified: [digest],
    rejected: [],
  });
  ports.verified.verifiedDigests.mockRejectedValue(
    new Error("verification store unreachable"),
  );
  expect(await checkRevertTarget({ service, digest }, ports)).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(
      `could not read the digests verified for ${service} to check ${digest}: verification store unreachable`,
    ),
  });
});

test("revertTargetOn asks the environment about app-delivery-revert and nothing else", () => {
  const flags = { features: { "app-delivery-revert": true } };
  vi.mocked(featureEnabled).mockReturnValue(true);
  revertTargetOn(flags);
  expect(featureEnabled).toHaveBeenCalledOnce();
  expect(featureEnabled).toHaveBeenCalledWith(flags, "app-delivery-revert");
});

test("revertTargetOn is false while the environment reports app-delivery-revert off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(revertTargetOn({ features: { "app-delivery-revert": false } })).toBe(
    false,
  );
});
