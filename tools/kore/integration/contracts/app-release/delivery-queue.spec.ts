import { expect, test, vi } from "vitest";
import {
  checkChangeScope,
  checkFlagStateChange,
  orderQueue,
  type AppQueueState,
  type ChangedFile,
  type FlagStatePorts,
  type QueueItem,
} from "../../../src/app-release/index.js";

const environment = { features: { "app-delivery-queue": true } };
const scopeEnvironment = { ...environment, name: "nonprod" };
const app = "leads";
const idle: AppQueueState = { bumpInFlight: false, bumpInRevertWindow: false };
const bumpInFlight: AppQueueState = {
  bumpInFlight: true,
  bumpInRevertWindow: false,
};
const bumpInRevertWindow: AppQueueState = {
  bumpInFlight: false,
  bumpInRevertWindow: true,
};

const flagOn: QueueItem = {
  kind: "flag-on",
  app,
  id: "leads-checkout-on",
  arrivedAt: new Date("2026-12-18T10:00:01Z"),
};
const bump: QueueItem = {
  kind: "bump",
  app,
  id: "leads-bump-checkout",
  arrivedAt: new Date("2026-12-18T10:00:02Z"),
};
const flagOff: QueueItem = {
  kind: "flag-off",
  app,
  id: "leads-checkout-off",
  arrivedAt: new Date("2026-12-18T10:00:03Z"),
};
const revert: QueueItem = {
  kind: "revert",
  app,
  id: "leads-bump-revert",
  arrivedAt: new Date("2026-12-18T10:00:04Z"),
};

const releasePath = "infra/environments/nonprod/services/leads.release.json";
const statePath = "infra/environments/nonprod/flags/leads.json";
const oldDigest = `sha256:${"a".repeat(64)}`;
const newDigest = `sha256:${"b".repeat(64)}`;
const attestation = `registry.example.com/leads@${oldDigest}`;

function releaseText(digest: string, attested: string): string {
  return JSON.stringify({
    metadata: { name: app },
    spec: {
      components: {
        frontend: { digest, attestation: attested },
      },
    },
  });
}

function stateText(flags: Record<string, boolean>): string {
  return JSON.stringify({ flags });
}

function nextOf(
  items: QueueItem[],
  state: AppQueueState,
): QueueItem | undefined {
  const order = orderQueue(environment, items, state);
  if (order.action !== "ordered") {
    throw new Error(`the queue refused the order: ${order.reason}`);
  }
  return order.next;
}

test("merges a mixed arrival as revert, flag-off, bump, then flag-on, and holds the flag-on while the bump runs", () => {
  const merged: string[] = [];
  let queued: QueueItem[] = [flagOn, bump, flagOff, revert];
  const merge = (state: AppQueueState): QueueItem | undefined => {
    const next = nextOf(queued, state);
    if (next !== undefined) {
      merged.push(next.id);
      queued = queued.filter((item) => item !== next);
    }
    return next;
  };

  expect(merge(idle)).toBe(revert);
  expect(merge(idle)).toBe(flagOff);
  expect(merge(idle)).toBe(bump);

  expect(orderQueue(environment, queued, bumpInFlight)).toEqual({
    action: "ordered",
    next: undefined,
    held: [
      {
        item: flagOn,
        reason: expect.stringContaining("because a bump is in flight"),
      },
    ],
  });
  expect(orderQueue(environment, queued, bumpInRevertWindow)).toEqual({
    action: "ordered",
    next: undefined,
    held: [
      {
        item: flagOn,
        reason: expect.stringContaining(
          "because a bump is in its revert window",
        ),
      },
    ],
  });

  expect(merge(idle)).toBe(flagOn);
  expect(merged).toEqual([revert.id, flagOff.id, bump.id, flagOn.id]);
});

test("refuses a flag state change that moves a digest in the release file, and says how to fix it", async () => {
  const result = checkChangeScope(scopeEnvironment, "flag-state", [
    {
      path: releasePath,
      before: releaseText(oldDigest, attestation),
      after: releaseText(newDigest, attestation),
    },
  ]);

  expect(result).toEqual({
    verdict: "refuse",
    reason: expect.stringContaining(
      "A flag-state pull request must not change a digest. To fix: restore spec.components.frontend.digest in",
    ),
  });
});

test("refuses a flag state change that moves an attestation in the release file, and says how to fix it", () => {
  const moved = `registry.example.com/leads@${newDigest}`;
  const result = checkChangeScope(scopeEnvironment, "flag-state", [
    {
      path: releasePath,
      before: releaseText(oldDigest, attestation),
      after: releaseText(oldDigest, moved),
    },
  ]);

  expect(result).toEqual({
    verdict: "refuse",
    reason: expect.stringContaining(
      "changes spec.components.frontend.attestation, a digest in a release file. A flag-state pull request must not change a digest. To fix: restore spec.components.frontend.attestation in",
    ),
  });
});

test("refuses a bump that touches a flag state file, and says how to fix it", () => {
  const files: ChangedFile[] = [
    {
      path: statePath,
      before: stateText({ "leads.new-checkout": false }),
      after: stateText({ "leads.new-checkout": true }),
    },
  ];

  expect(checkChangeScope(scopeEnvironment, "bump", files)).toEqual({
    verdict: "refuse",
    reason: expect.stringContaining(
      `${statePath} is a flag state file. A bump pull request must not change a flag state file. To fix: take ${statePath} out of this pull request`,
    ),
  });
});

test("passes a flag state change that touches only the flag state file", () => {
  const files: ChangedFile[] = [
    {
      path: statePath,
      before: stateText({ "leads.new-checkout": false }),
      after: stateText({
        "leads.new-checkout": false,
        "leads.dark-mode": false,
      }),
    },
  ];

  expect(checkChangeScope(scopeEnvironment, "flag-state", files)).toEqual({
    verdict: "pass",
  });
});

test("passes a bump that moves only a release file and leaves the flag state file out of its diff", () => {
  const files: ChangedFile[] = [
    {
      path: releasePath,
      before: releaseText(oldDigest, attestation),
      after: releaseText(newDigest, `registry.example.com/leads@${newDigest}`),
    },
  ];

  expect(checkChangeScope(scopeEnvironment, "bump", files)).toEqual({
    verdict: "pass",
  });
});

test("lets a flag state change that keeps a retired name pass without reading any manifest", async () => {
  const releaseFile = { read: vi.fn(async () => undefined) };
  const verifiedManifest = {
    read: vi.fn(async () => ({ service: app, flags: [] })),
  };
  const parseFlagState = vi.fn(() => ({ state: {}, failures: [] }));
  const ports: FlagStatePorts = {
    releaseFile,
    verifiedManifest,
    parseFlagState,
  };

  const decision = await checkFlagStateChange(
    environment,
    {
      service: app,
      oldState: stateText({
        "leads.retired-banner": true,
        "leads.new-checkout": true,
      }),
      newState: stateText({
        "leads.retired-banner": true,
        "leads.new-checkout": false,
      }),
    },
    ports,
  );

  expect(decision).toEqual({
    action: "allowed",
    reason: `no flag of ${app} turns on, so no flags manifest is read.`,
  });
  expect(releaseFile.read).not.toHaveBeenCalled();
  expect(verifiedManifest.read).not.toHaveBeenCalled();
  expect(parseFlagState).not.toHaveBeenCalled();
});
