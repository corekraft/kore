import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { checkRevertTarget } from "./revert-target.js";
import {
  planRevert,
  withRejectedDigest,
  type RevertInput,
} from "./revert-record.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./revert-target.js", () => ({ checkRevertTarget: vi.fn() }));

const service = "leads";
const repository = "corekraft/leads-app";
const badDigest = `sha256:${"a".repeat(64)}`;
const targetDigest = `sha256:${"b".repeat(64)}`;
const oldDigest = `sha256:${"e".repeat(64)}`;
const bumpCommit = "c".repeat(40);
const environment = { features: { "app-delivery-revert": true } };

function component(digest: string, rejected: string[] = []) {
  return {
    digest,
    attestation: `registry.example.com/leads@${digest}`,
    rejected,
  };
}

function recordWith(components: Record<string, ReturnType<typeof component>>) {
  return {
    metadata: { name: service },
    spec: { commit: "d".repeat(40), revertWindowMinutes: 20, components },
  };
}

const record = recordWith({
  frontend: component(badDigest),
  bff: component(targetDigest, [oldDigest]),
});
const input: RevertInput = {
  service,
  repository,
  badDigest,
  targetDigest,
  bumpCommit,
  record,
};

function portsOf() {
  return {
    ranOnVps: { ranOnVpsDigests: vi.fn() },
    verified: { verifiedDigests: vi.fn() },
    rejected: { rejectedDigests: vi.fn() },
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset().mockReturnValue(true);
  vi.mocked(checkRevertTarget)
    .mockReset()
    .mockResolvedValue({ item: "revert-target", verdict: "pass" });
});

test("a revert to a target that passes returns the plan: git revert of the bump commit as an argument array, in the repository, with the bad digest on the rejected list", async () => {
  const ports = portsOf();
  expect(await planRevert(environment, input, ports)).toEqual({
    item: "revert",
    verdict: "pass",
    plan: {
      repository,
      command: ["git", "revert", "--no-edit", bumpCommit],
      record: recordWith({
        frontend: component(badDigest, [badDigest]),
        bff: component(targetDigest, [oldDigest]),
      }),
    },
  });
  expect(checkRevertTarget).toHaveBeenCalledWith(
    environment,
    { service, digest: targetDigest },
    ports,
  );
});

test("a revert is refused with the reason of the revert target check when the target fails, and no plan is built", async () => {
  const reason = `the digest ${targetDigest} of ${service} never deployed to vps. To fix: revert to a digest that already ran on vps.`;
  vi.mocked(checkRevertTarget).mockResolvedValue({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason,
  });
  expect(await planRevert(environment, input, portsOf())).toEqual({
    item: "revert",
    verdict: "fail",
    reason,
  });
});

test("a revert is refused while app-delivery-revert is off, the reason names the flag, and the target check does not run", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(await planRevert(environment, input, portsOf())).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(
      /the flag app-delivery-revert is off\..*To fix:/,
    ),
  });
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-revert",
  );
  expect(checkRevertTarget).not.toHaveBeenCalled();
});

test("a revert of a digest that no component holds is refused, and the reason names the digest", async () => {
  const unheld = {
    ...input,
    record: recordWith({ frontend: component(targetDigest) }),
  };
  expect(await planRevert(environment, unheld, portsOf())).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(
      new RegExp(`${badDigest} .*${service}.*To fix:`),
    ),
  });
});

test("a revert of a digest that two components hold is refused, and the reason names both components", async () => {
  const shared = {
    ...input,
    record: recordWith({
      frontend: component(badDigest),
      bff: component(badDigest),
    }),
  };
  expect(await planRevert(environment, shared, portsOf())).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(/frontend.*bff/),
  });
});

test("a bump commit that is not a full 40-character SHA is refused, so no option can reach git", async () => {
  expect(
    await planRevert(
      environment,
      { ...input, bumpCommit: "--upload-pack=x" },
      portsOf(),
    ),
  ).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(/bump commit .*40-character.*To fix:/),
  });
});

test("withRejectedDigest adds the digest once, and a second call leaves the record as the first left it", () => {
  const once = withRejectedDigest(record, badDigest);
  expect(once.spec.components.frontend?.rejected).toEqual([badDigest]);
  expect(withRejectedDigest(once, badDigest)).toEqual(once);
});

test("withRejectedDigest keeps every digest already on the rejected list, and refuses a digest no component holds", () => {
  const seeded = recordWith({ frontend: component(badDigest, [oldDigest]) });
  expect(
    withRejectedDigest(seeded, badDigest).spec.components.frontend?.rejected,
  ).toEqual([oldDigest, badDigest]);
  expect(() => withRejectedDigest(record, `sha256:${"f".repeat(64)}`)).toThrow(
    new RegExp("sha256:f+ .*no component.*To fix:"),
  );
});
