import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { checkRevertTarget } from "./revert-target.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const service = "leads";
const digest = `sha256:${"a".repeat(64)}`;
const otherDigest = `sha256:${"b".repeat(64)}`;
const environment = { features: { "app-delivery-revert": true } };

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
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("a revert target that ran on vps, is verified and is not rejected passes", async () => {
  const ports = portsOf({
    ranOnVps: [otherDigest, digest],
    verified: [digest],
    rejected: [otherDigest],
  });
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toEqual({
    item: "revert-target",
    verdict: "pass",
  });
  expect(ports.ranOnVps.ranOnVpsDigests).toHaveBeenCalledWith(service);
  expect(ports.verified.verifiedDigests).toHaveBeenCalledWith(service);
  expect(ports.rejected.rejectedDigests).toHaveBeenCalledWith(service);
});

test("a revert target is refused while the app-delivery-revert flag is off, and the reason names the flag and says it is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = portsOf({
    ranOnVps: [digest],
    verified: [digest],
    rejected: [],
  });
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringMatching(
      /the flag app-delivery-revert is off\..*To fix:/,
    ),
  });
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-revert",
  );
  expect(ports.ranOnVps.ranOnVpsDigests).not.toHaveBeenCalled();
});

test("a revert target that never ran on vps is refused, and the reason says never deployed and names the digest", async () => {
  const ports = portsOf({
    ranOnVps: [otherDigest],
    verified: [digest],
    rejected: [],
  });
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toMatchObject({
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
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toMatchObject({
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
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toMatchObject({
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
  expect(
    await checkRevertTarget(environment, { service, digest }, ports),
  ).toMatchObject({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(
      `could not read the digests verified for ${service} to check ${digest}: verification store unreachable`,
    ),
  });
});
