import { expect, test, vi } from "vitest";
import { bumpChecklistFlag } from "./bump-checklist-gate.js";
import { failed, passed, type ChecklistItem } from "./bump-checklist-result.js";
import type { QueueItem } from "./delivery-queue.js";
import {
  decideDeliveryPass,
  type DeliveryPassInput,
  type DeliveryPassPorts,
} from "./delivery-pass-decision.js";
import { queueFlag } from "./queue-flag.js";
import { revertWatchFlag } from "./revert-watch-flag.js";

function environment(features: Record<string, boolean> = {}) {
  return { name: "nonprod", features };
}

function queued(kind: QueueItem["kind"], id: string, time: string): QueueItem {
  return {
    kind,
    app: "undercurrent",
    id,
    arrivedAt: new Date(`2026-12-18T${time}:00Z`),
  };
}

function fakePorts() {
  const pass = (item: ChecklistItem) => vi.fn(() => passed(item));
  const checks = {
    "diff-scope": pass("diff-scope"),
    "signer-trusted": pass("signer-trusted"),
    "signature-and-attestations": pass("signature-and-attestations"),
    "attested-repository": pass("attested-repository"),
    "version-greater": pass("version-greater"),
    "digest-not-rejected": pass("digest-not-rejected"),
    "registry-holds-digest": pass("registry-holds-digest"),
    "flags-default-off": pass("flags-default-off"),
    "safety-pattern": pass("safety-pattern"),
  };
  const read = vi.fn(async () => undefined);
  const manifest = vi.fn(async () => ({ service: "undercurrent", flags: [] }));
  const parse = vi.fn(() => ({ state: {}, failures: [] }));
  const status = vi.fn(async () => ({ synced: true, healthy: true }));
  const ports: DeliveryPassPorts = {
    checklist: checks,
    flagState: {
      releaseFile: { read },
      verifiedManifest: { read: manifest },
      parseFlagState: parse,
    },
    revert: { applicationStatus: { status } },
  };
  return {
    ports,
    checks,
    read,
    status,
    all: [...Object.values(checks), read, manifest, parse, status],
  };
}

function expectNoCalls(spies: readonly { mock: { calls: unknown[] } }[]) {
  expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
}

function baseInput(): DeliveryPassInput {
  return {
    app: "undercurrent",
    queueItems: [],
    queueState: { bumpInFlight: false, bumpInRevertWindow: false },
    pullRequest: {
      kind: "bump",
      files: [
        {
          path: "infra/environments/nonprod/services/undercurrent.release.json",
          before: "{}",
          after: "{}",
        },
      ],
    },
    flagState: {
      service: "undercurrent",
      oldState: '{"flags":{}}',
      newState: '{"flags":{}}',
    },
    revert: {
      app: { metadata: { name: "undercurrent" }, spec: {} },
      bumpedAt: new Date("2026-12-18T10:00:00Z"),
      now: new Date("2026-12-18T10:30:00Z"),
    },
  };
}

const skipped = (flag: string) => ({
  state: "skipped",
  reason: "flag off",
  flag,
});

test("skips every part with the reason flag off and calls no port when every flag is off", async () => {
  const fake = fakePorts();
  const decision = await decideDeliveryPass(
    environment(),
    baseInput(),
    fake.ports,
  );
  expect(decision).toEqual({
    app: "undercurrent",
    bumpChecklist: skipped(bumpChecklistFlag),
    queueOrder: skipped(queueFlag),
    changeScope: skipped(queueFlag),
    flagState: skipped(queueFlag),
    revertWatch: skipped(revertWatchFlag),
  });
  expectNoCalls(fake.all);
});

test("with only the bump checklist flag on, runs the checklist and no other part", async () => {
  const fake = fakePorts();
  const decision = await decideDeliveryPass(
    environment({ [bumpChecklistFlag]: true }),
    baseInput(),
    fake.ports,
  );
  expect(decision.bumpChecklist).toMatchObject({
    state: "decided",
    decision: { verdict: "pass" },
  });
  expect(decision.queueOrder).toEqual(skipped(queueFlag));
  expect(decision.changeScope).toEqual(skipped(queueFlag));
  expect(decision.flagState).toEqual(skipped(queueFlag));
  expect(decision.revertWatch).toEqual(skipped(revertWatchFlag));
  expect(fake.checks["diff-scope"]).toHaveBeenCalledTimes(1);
  expectNoCalls([fake.read, fake.status]);
});

test("with only the queue flag on, runs the queue order, the change scope and the flag state, and no other part", async () => {
  const fake = fakePorts();
  const decision = await decideDeliveryPass(
    environment({ [queueFlag]: true }),
    baseInput(),
    fake.ports,
  );
  expect(decision.queueOrder).toEqual({
    state: "decided",
    decision: { action: "ordered", next: null, held: [] },
  });
  expect(decision.changeScope).toEqual({
    state: "decided",
    decision: { verdict: "pass" },
  });
  expect(decision.flagState).toEqual({
    state: "decided",
    decision: {
      action: "allowed",
      reason: expect.stringContaining("no flag of undercurrent turns on"),
    },
  });
  expect(decision.bumpChecklist).toEqual(skipped(bumpChecklistFlag));
  expect(decision.revertWatch).toEqual(skipped(revertWatchFlag));
  expectNoCalls(fake.all);
});

test("with only the revert watch flag on, runs the revert watch and no other part", async () => {
  const fake = fakePorts();
  const decision = await decideDeliveryPass(
    environment({ [revertWatchFlag]: true }),
    baseInput(),
    fake.ports,
  );
  expect(decision.revertWatch).toEqual({
    state: "decided",
    decision: {
      action: "healthy",
      reason: expect.stringContaining("Synced and Healthy"),
    },
  });
  expect(decision.bumpChecklist).toEqual(skipped(bumpChecklistFlag));
  expect(decision.queueOrder).toEqual(skipped(queueFlag));
  expect(fake.status).toHaveBeenCalledTimes(1);
  expect(fake.checks["diff-scope"]).not.toHaveBeenCalled();
  expectNoCalls([fake.read]);
});

test("counts a part as off when its flag cannot be read", async () => {
  const features = new Proxy<Record<string, boolean>>(
    {},
    {
      get(_target, flag) {
        if (flag === revertWatchFlag) {
          throw new Error("the features of nonprod could not be read");
        }
        return flag === queueFlag ? true : undefined;
      },
    },
  );
  const fake = fakePorts();
  const decision = await decideDeliveryPass(
    { name: "nonprod", features },
    baseInput(),
    fake.ports,
  );
  expect(decision.revertWatch).toEqual(skipped(revertWatchFlag));
  expect(decision.queueOrder).toEqual({
    state: "decided",
    decision: { action: "ordered", next: null, held: [] },
  });
  expectNoCalls([fake.status]);
});

test("orders a mixed arrival as orderQueue does, with the queue flag on", async () => {
  const items = [
    queued("bump", "bump-1", "10:00"),
    queued("flag-on", "flag-on-1", "09:00"),
    queued("flag-off", "flag-off-1", "11:00"),
    queued("revert", "revert-1", "12:00"),
  ];
  const decision = await decideDeliveryPass(
    environment({ [queueFlag]: true }),
    {
      ...baseInput(),
      queueItems: items,
      queueState: { bumpInFlight: true, bumpInRevertWindow: false },
    },
    fakePorts().ports,
  );
  expect(decision.queueOrder).toEqual({
    state: "decided",
    decision: {
      action: "ordered",
      next: { ...items[3], arrivedAt: "2026-12-18T12:00:00.000Z" },
      held: [
        {
          item: { ...items[1], arrivedAt: "2026-12-18T09:00:00.000Z" },
          reason: expect.stringContaining("a bump is in flight"),
        },
      ],
    },
  });
});

test("refuses the bump when a checklist check fails, with its reason", async () => {
  const fake = fakePorts();
  fake.checks["diff-scope"] = vi.fn(() =>
    failed(
      "diff-scope",
      "the diff changes a file outside the release. To fix: remove it.",
    ),
  );
  const decision = await decideDeliveryPass(
    environment({ [bumpChecklistFlag]: true }),
    baseInput(),
    fake.ports,
  );
  expect(decision.bumpChecklist).toEqual({
    state: "refused",
    reason: expect.stringContaining(
      "the diff changes a file outside the release",
    ),
  });
});

test("refuses the revert watch when its flag is on and no bump is given", async () => {
  const input = baseInput();
  delete input.revert;
  const decision = await decideDeliveryPass(
    environment({ [revertWatchFlag]: true }),
    input,
    fakePorts().ports,
  );
  expect(decision.revertWatch).toEqual({
    state: "refused",
    reason: expect.stringContaining("no bump was given for undercurrent"),
  });
});

test("returns a plain JSON decision and changes no input", async () => {
  const input: DeliveryPassInput = {
    ...baseInput(),
    queueItems: [queued("revert", "revert-1", "12:00")],
  };
  const before = structuredClone(input);
  const decision = await decideDeliveryPass(
    environment({
      [bumpChecklistFlag]: true,
      [queueFlag]: true,
      [revertWatchFlag]: true,
    }),
    input,
    fakePorts().ports,
  );
  expect(input).toEqual(before);
  expect(JSON.parse(JSON.stringify(decision))).toEqual(decision);
});
