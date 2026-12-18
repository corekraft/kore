import { expect, test } from "vitest";
import {
  checkChangeScope,
  type ChangedFile,
  type ChangeKind,
} from "./change-scope.js";

const on = {
  name: "nonprod",
  features: { "app-delivery-queue": true },
};
const off = { name: "nonprod", features: {} };

const flagState = "infra/environments/nonprod/flags/undercurrent.json";
const release = "infra/environments/nonprod/services/undercurrent.release.json";
const record = "infra/environments/nonprod/services/undercurrent.json";

const sha = (character: string) => `sha256:${character.repeat(64)}`;

function flags(values: Record<string, boolean>): string {
  return JSON.stringify({ flags: values });
}

function releaseText(digest: string, rejected: string[] = []): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "undercurrent" },
    spec: {
      commit: "c".repeat(40),
      components: {
        frontend: {
          digest,
          attestation: `ghcr.io/corekraft/undercurrent/frontend@${digest}`,
          ...(rejected.length > 0 ? { rejected } : {}),
        },
      },
    },
  });
}

function change(
  path: string,
  before: string | null,
  after: string | null,
): ChangedFile {
  return { path, before, after };
}

test("passes a flag-state change that edits only the flag state file of one app", () => {
  expect(
    checkChangeScope(on, "flag-state", [
      change(
        flagState,
        flags({ "undercurrent.cockpit-screen": false }),
        flags({ "undercurrent.cockpit-screen": true }),
      ),
    ]),
  ).toEqual({ verdict: "pass" });
});

test("passes a bump that changes only the digest and attestation of a release file", () => {
  expect(
    checkChangeScope(on, "bump", [
      change(release, releaseText(sha("a")), releaseText(sha("b"))),
    ]),
  ).toEqual({ verdict: "pass" });
});

test("passes a bump that does not touch the flag state file, whatever that file holds", () => {
  expect(
    checkChangeScope(on, "bump", [
      change(release, releaseText(sha("a")), releaseText(sha("b"))),
    ]),
  ).toEqual({ verdict: "pass" });
});

test("refuses a flag-state change that moves a digest in a release file, and names the file and the digest field", () => {
  expect(
    checkChangeScope(on, "flag-state", [
      change(
        flagState,
        flags({ "undercurrent.cockpit-screen": false }),
        flags({ "undercurrent.cockpit-screen": true }),
      ),
      change(release, releaseText(sha("a")), releaseText(sha("b"))),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining(release),
  });
});

test("refuses a flag-state change that moves a digest, and names the digest field and the rule", () => {
  const result = checkChangeScope(on, "flag-state", [
    change(release, releaseText(sha("a")), releaseText(sha("b"))),
  ]);
  expect(result).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining("spec.components.frontend.digest"),
  });
  expect(result).toMatchObject({
    reason: expect.stringContaining("must not change a digest"),
  });
});

test("refuses a flag-state change that adds an entry to the rejected list of a release file", () => {
  expect(
    checkChangeScope(on, "flag-state", [
      change(release, releaseText(sha("a")), releaseText(sha("a"), [sha("b")])),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining("spec.components.frontend.rejected"),
  });
});

test("refuses a flag-state change that edits a release file without a digest, and names the file and the rule", () => {
  const before = releaseText(sha("a"));
  const after = before.replace("c".repeat(40), "d".repeat(40));
  expect(
    checkChangeScope(on, "flag-state", [change(release, before, after)]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining(
      `${release} is a release file. A flag-state pull request may change only the flag state files`,
    ),
  });
});

test("refuses a flag-state change whose release file cannot be read as JSON, and names the file", () => {
  expect(
    checkChangeScope(on, "flag-state", [
      change(release, releaseText(sha("a")), "{not json"),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining(`${release} cannot be read`),
  });
});

test("refuses a bump that changes a flag state file, and names the file and the rule", () => {
  expect(
    checkChangeScope(on, "bump", [
      change(
        flagState,
        flags({ "undercurrent.cockpit-screen": false }),
        flags({ "undercurrent.cockpit-screen": true }),
      ),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining(
      `${flagState} is a flag state file. A bump pull request must not change a flag state file`,
    ),
  });
});

test("refuses a change to an app record, a path outside both the flag state and release files, for either kind", () => {
  const outside = change(record, "{}", '{"changed":true}');
  for (const kind of ["bump", "flag-state"] as const) {
    expect(checkChangeScope(on, kind, [outside])).toMatchObject({
      verdict: "refuse",
      reason: expect.stringContaining(record),
    });
  }
});

test("refuses a flag state file of another environment, because it is outside this environment", () => {
  const prodFlags = "infra/environments/prod/flags/undercurrent.json";
  expect(
    checkChangeScope(on, "flag-state", [
      change(
        prodFlags,
        flags({}),
        flags({ "undercurrent.cockpit-screen": true }),
      ),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining(prodFlags),
  });
});

test("refuses every change while app-delivery-queue is off, and the reason names the flag", () => {
  const flagChange = change(
    flagState,
    flags({ "undercurrent.cockpit-screen": false }),
    flags({ "undercurrent.cockpit-screen": true }),
  );
  const bumpChange = change(
    release,
    releaseText(sha("a")),
    releaseText(sha("b")),
  );
  expect(checkChangeScope(off, "flag-state", [flagChange])).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining("app-delivery-queue"),
  });
  expect(checkChangeScope(off, "bump", [bumpChange])).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining("app-delivery-queue"),
  });
});

test("refuses a change kind it does not know, and names the kind", () => {
  expect(
    checkChangeScope(on, "promotion" as ChangeKind, [
      change(release, releaseText(sha("a")), releaseText(sha("b"))),
    ]),
  ).toMatchObject({
    verdict: "refuse",
    reason: expect.stringContaining("promotion"),
  });
});
