import { expect, test } from "vitest";
import {
  checkAttestedRepository,
  checkDiffScope,
  checkDigestNotRejected,
  checkFlagsDefaultOff,
  checkRegistryHoldsDigest,
  checkSafetyPattern,
  checkSignatureAndAttestations,
  checkSignerTrusted,
  checkVersionGreater,
  harnessMergeCommand,
  mergeBumpWhenItemsPass,
  type ChecklistChecks,
} from "../../../src/app-release/index.js";
import { RecordingRunner, type RunResult } from "../../../src/runtime/index.js";

const digest = `sha256:${"b".repeat(64)}`;
const reference = `ghcr.io/corekraft/leads/frontend@${digest}`;
const platformSigner = "platform-images-workflow";
const bothOn = {
  features: { "app-delivery": true, "app-delivery-bump-checklist": true },
};
const open: RunResult = { stdout: "OPEN\n", stderr: "", code: 0 };
const merged: RunResult = { stdout: "MERGED\n", stderr: "", code: 0 };
const done: RunResult = { stdout: "", stderr: "", code: 0 };

function checksFor(signer: string): ChecklistChecks {
  return {
    "diff-scope": () =>
      checkDiffScope({
        changedValues: async () => [
          {
            file: "service.release.yaml",
            path: "spec.components.frontend.digest",
          },
        ],
      }),
    "signer-trusted": () => checkSignerTrusted(signer, [platformSigner]),
    "signature-and-attestations": () =>
      checkSignatureAndAttestations(reference, {
        verifySignature: async () => true,
        verifyAttestation: async () => true,
      }),
    "attested-repository": () =>
      checkAttestedRepository("corekraft/leads", "corekraft/leads"),
    "version-greater": () =>
      checkVersionGreater("v1.2.1", "frontend", {
        deployedRecord: async () => ({
          digest: `sha256:${"a".repeat(64)}`,
          version: "v1.2.0",
        }),
      }),
    "digest-not-rejected": () =>
      checkDigestNotRejected(
        { service: "frontend", digests: [digest] },
        { rejectedDigests: async () => [] },
      ),
    "registry-holds-digest": () =>
      checkRegistryHoldsDigest(reference, { holdsDigest: async () => true }),
    "flags-default-off": () =>
      checkFlagsDefaultOff({
        flags: async () => [{ name: "new-cart", default: false }],
      }),
    "safety-pattern": () =>
      checkSafetyPattern({ safetyPattern: async () => "feature-flagged" }),
  };
}

function judgeMergeCalls(runner: RecordingRunner) {
  return runner.calls.filter((call) => call.command === "harness");
}

test("issues the judge merge command once, and no second time for the same head, when every checklist item passes", async () => {
  const runner = new RecordingRunner([open, done, merged]);
  const command = harnessMergeCommand(runner);

  expect(
    await mergeBumpWhenItemsPass(
      bothOn,
      42,
      checksFor(platformSigner),
      command,
    ),
  ).toEqual({ verdict: "merged", pullRequest: 42 });
  expect(
    await mergeBumpWhenItemsPass(
      bothOn,
      42,
      checksFor(platformSigner),
      command,
    ),
  ).toEqual({ verdict: "already-merged", pullRequest: 42 });

  expect(judgeMergeCalls(runner)).toEqual([
    { command: "harness", args: ["judge", "merge", "42"] },
  ]);
});

test("issues no merge command and names the failed item when one checklist item fails", async () => {
  const runner = new RecordingRunner([open]);
  const command = harnessMergeCommand(runner);

  const delivery = await mergeBumpWhenItemsPass(
    bothOn,
    42,
    checksFor("an-untrusted-signer"),
    command,
  );

  expect(delivery).toMatchObject({ verdict: "held", pullRequest: 42 });
  expect(
    delivery.verdict === "held" ? delivery.failed.map((r) => r.item) : [],
  ).toEqual(["signer-trusted"]);
  expect(judgeMergeCalls(runner)).toEqual([]);
});
