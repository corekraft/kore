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
const badDigest = `sha256:${"a".repeat(64)}`;
const targetDigest = `sha256:${"b".repeat(64)}`;
const oldDigest = `sha256:${"e".repeat(64)}`;
const bumpCommit = "c".repeat(40);
const environment = { features: { "app-delivery-revert": true } };
const revertArgv = ["git", "revert", "--no-edit", bumpCommit];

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
    runner: { run: vi.fn(async () => undefined) },
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset().mockReturnValue(true);
  vi.mocked(checkRevertTarget)
    .mockReset()
    .mockResolvedValue({ item: "revert-target", verdict: "pass" });
});

test("a revert to a target that passes runs git revert of the bump commit as an argument array, and the plan adds the bad digest to the rejected list", async () => {
  const ports = portsOf();
  expect(await planRevert(environment, input, ports)).toEqual({
    item: "revert",
    verdict: "pass",
    plan: {
      command: revertArgv,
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
  expect(ports.runner.run).toHaveBeenCalledWith(revertArgv);
});

test("a revert is refused with the reason of the revert target check when the target fails, and git does not run", async () => {
  const reason = `the digest ${targetDigest} of ${service} never deployed to vps. To fix: revert to a digest that already ran on vps.`;
  vi.mocked(checkRevertTarget).mockResolvedValue({
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason,
  });
  const ports = portsOf();
  expect(await planRevert(environment, input, ports)).toEqual({
    item: "revert",
    verdict: "fail",
    reason,
  });
  expect(ports.runner.run).not.toHaveBeenCalled();
});

test("a revert is refused while app-delivery-revert is off, the reason names the flag, and neither the target check nor git runs", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = portsOf();
  expect(await planRevert(environment, input, ports)).toMatchObject({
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
  expect(ports.runner.run).not.toHaveBeenCalled();
});

test("a revert of a digest that no component holds is refused, and the reason names the digest", async () => {
  const ports = portsOf();
  const unheld = {
    ...input,
    record: recordWith({ frontend: component(targetDigest) }),
  };
  expect(await planRevert(environment, unheld, ports)).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(
      new RegExp(`${badDigest} .*${service}.*To fix:`),
    ),
  });
  expect(ports.runner.run).not.toHaveBeenCalled();
});

test("a revert of a digest that two components hold is refused, and the reason names both components", async () => {
  const ports = portsOf();
  const shared = {
    ...input,
    record: recordWith({
      frontend: component(badDigest),
      bff: component(badDigest),
    }),
  };
  expect(await planRevert(environment, shared, ports)).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(/frontend.*bff/),
  });
  expect(ports.runner.run).not.toHaveBeenCalled();
});

test("a bump commit that is not a full 40-character SHA is refused before git runs, so no option can reach git", async () => {
  const ports = portsOf();
  expect(
    await planRevert(
      environment,
      { ...input, bumpCommit: "--upload-pack=x" },
      ports,
    ),
  ).toMatchObject({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(/bump commit .*40-character.*To fix:/),
  });
  expect(ports.runner.run).not.toHaveBeenCalled();
});

test("a revert whose runner throws is refused, names the revert item and carries the message of the port", async () => {
  const ports = portsOf();
  ports.runner.run.mockRejectedValue(new Error("git: merge conflict"));
  expect(await planRevert(environment, input, ports)).toEqual({
    item: "revert",
    verdict: "fail",
    reason: expect.stringMatching(
      /the revert of leads did not run.*git: merge conflict.*To fix:/,
    ),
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
