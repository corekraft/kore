import { describe, expect, test } from "vitest";
import { decideDeliveryPass } from "./delivery-pass-decision.js";
import { readDeliveryPassFacts } from "./delivery-pass-facts.js";

const digest = `sha256:${"b".repeat(64)}`;
const reference = `ghcr.io/corekraft/reference/frontend@${digest}`;
const signer =
  "https://github.com/corekraft/reference/.github/workflows/release.yml@refs/tags/v1.2.3";

function factsFile(overrides: Record<string, unknown> = {}) {
  return {
    app: "reference",
    queueItems: [],
    queueState: { bumpInFlight: false, bumpInRevertWindow: false },
    pullRequest: { kind: "bump", files: [] },
    facts: {
      changedValues: [
        {
          file: "infra/environments/nonprod/services/reference.release.json",
          path: "spec.components.frontend.digest",
        },
      ],
      candidate: { service: "reference", digests: [digest] },
      reference,
      signer,
      trustList: [signer],
      signature: {
        verified: true,
        attestations: [
          "urn:kore:eval-result:v1",
          "urn:kore:flags-manifest:v1",
          "urn:kore:migration-plan:v1",
        ],
      },
      attestedRepository: "corekraft/reference",
      recordRepository: "corekraft/reference",
      version: "v1.2.3",
      deployed: null,
      rejectedDigests: [],
      registryHolds: [reference],
      flagsManifest: [{ name: "reference.newPanel", default: false }],
      safetyPattern: "feature-flagged",
      releaseFile: null,
      verifiedManifests: {},
      applicationStatus: { synced: true, healthy: true },
    },
    ...overrides,
  };
}

function textOf(document: unknown): string {
  return JSON.stringify(document);
}

const everyFlagOff = { name: "nonprod", features: {} };

describe("the facts file refuses a document it cannot decide from", () => {
  test("refuses text that is not JSON, naming the document", () => {
    expect(() => readDeliveryPassFacts("{")).toThrow(
      "the facts file is not JSON",
    );
  });

  test("refuses a facts file that leaves out a fact, and names each missing key", () => {
    const { registryHolds: _omitted, ...rest } = factsFile().facts;
    expect(() =>
      readDeliveryPassFacts(textOf({ ...factsFile(), facts: rest })),
    ).toThrow('the facts file is missing "registryHolds"');
  });

  test("refuses a queue arrival that is not a date, and names the field", () => {
    const document = factsFile({
      queueItems: [
        { kind: "bump", app: "reference", id: "pr-7", arrivedAt: "yesterday" },
      ],
    });
    expect(() => readDeliveryPassFacts(textOf(document))).toThrow(
      '"queueItems[0].arrivedAt" is not a date',
    );
  });

  test("refuses a revert time that is not a date, and names the field", () => {
    const document = factsFile({
      revert: {
        app: { metadata: { name: "reference" }, spec: {} },
        bumpedAt: "soon",
        now: "2026-12-18T10:00:00.000Z",
      },
    });
    expect(() => readDeliveryPassFacts(textOf(document))).toThrow(
      '"revert.bumpedAt" is not a date',
    );
  });

  test("refuses a queue that is not a list, and names the key", () => {
    expect(() =>
      readDeliveryPassFacts(textOf(factsFile({ queueItems: "none" }))),
    ).toThrow('the facts file key "queueItems" is not a list');
  });

  test("refuses a revert that leaves out its bump time, and names the key", () => {
    const document = factsFile({
      revert: {
        app: { metadata: { name: "reference" }, spec: {} },
        now: "2026-12-18T10:00:00.000Z",
      },
    });
    expect(() => readDeliveryPassFacts(textOf(document))).toThrow(
      'the facts file is missing "bumpedAt" under "revert"',
    );
  });
});

describe("the facts file feeds each port", () => {
  test("reads each queue arrival as a date, the order the queue sorts by", () => {
    const { input } = readDeliveryPassFacts(
      textOf(
        factsFile({
          queueItems: [
            {
              kind: "bump",
              app: "reference",
              id: "pr-7",
              arrivedAt: "2026-12-18T09:00:00.000Z",
            },
          ],
        }),
      ),
    );
    expect(input.queueItems[0]?.arrivedAt).toEqual(
      new Date("2026-12-18T09:00:00.000Z"),
    );
  });

  test("the registry check passes when the registry facts hold the digest, and fails when they do not", async () => {
    const held = readDeliveryPassFacts(textOf(factsFile())).ports.checklist;
    const missing = readDeliveryPassFacts(
      textOf(factsFile({ facts: { ...factsFile().facts, registryHolds: [] } })),
    ).ports.checklist;
    expect(await held["registry-holds-digest"]()).toEqual({
      item: "registry-holds-digest",
      verdict: "pass",
    });
    expect(await missing["registry-holds-digest"]()).toMatchObject({
      verdict: "fail",
    });
  });

  test("refuses a flag state that turns on a flag its verified manifest does not declare", async () => {
    const document = factsFile({
      flagState: {
        service: "reference",
        oldState: '{"flags":{}}',
        newState: '{"flags":{"reference.undeclared":true}}',
      },
    });
    const { input, ports } = readDeliveryPassFacts(
      textOf({
        ...document,
        facts: {
          ...document.facts,
          releaseFile: { spec: { components: { frontend: { digest } } } },
          verifiedManifests: {
            [digest]: {
              service: "reference",
              flags: [{ name: "reference.newPanel" }],
            },
          },
        },
      }),
    );
    const decision = await decideDeliveryPass(
      { name: "nonprod", features: { "app-delivery-queue": true } },
      input,
      ports,
    );
    expect(decision.flagState).toMatchObject({ state: "refused" });
    expect(JSON.stringify(decision.flagState)).toContain(
      "flag reference.undeclared is not declared",
    );
  });
});

describe("one delivery pass decides from the facts file", () => {
  test("with every flag off, the pass skips each of its five parts", async () => {
    const { input, ports } = readDeliveryPassFacts(textOf(factsFile()));
    const decision = await decideDeliveryPass(everyFlagOff, input, ports);
    for (const part of [
      decision.bumpChecklist,
      decision.queueOrder,
      decision.changeScope,
      decision.flagState,
      decision.revertWatch,
    ]) {
      expect(part).toMatchObject({ state: "skipped", reason: "flag off" });
    }
  });

  test("with the queue flag on, a revert that arrives last is ordered first", async () => {
    const { input, ports } = readDeliveryPassFacts(
      textOf(
        factsFile({
          queueItems: [
            {
              kind: "bump",
              app: "reference",
              id: "pr-1",
              arrivedAt: "2026-12-18T09:00:00.000Z",
            },
            {
              kind: "flag-on",
              app: "reference",
              id: "flag-1",
              arrivedAt: "2026-12-18T08:00:00.000Z",
            },
            {
              kind: "revert",
              app: "reference",
              id: "rv-1",
              arrivedAt: "2026-12-18T10:00:00.000Z",
            },
          ],
        }),
      ),
    );
    const decision = await decideDeliveryPass(
      { name: "nonprod", features: { "app-delivery-queue": true } },
      input,
      ports,
    );
    expect(decision.queueOrder).toMatchObject({
      state: "decided",
      decision: { next: { id: "rv-1", kind: "revert" } },
    });
  });
});
