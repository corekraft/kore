import { expect, test } from "vitest";
import { specDigest } from "./backup-request-job-record.js";
import { template } from "./backup-request-job.fixtures.js";

type Pod = Record<string, unknown>;

function withPod(change: (pod: Pod) => void): Record<string, unknown> {
  const spec = template();
  change((spec.template as { spec: Pod }).spec);
  return spec;
}

function firstContainer(pod: Pod): Record<string, unknown> {
  return (pod.containers as Record<string, unknown>[])[0]!;
}

test("gives the same digest once the server has filled in the defaultMode of a volume", () => {
  const defaulted = withPod((pod) => {
    const volume = (pod.volumes as { secret: Record<string, unknown> }[])[0]!;
    volume.secret.defaultMode = 420;
  });

  expect(specDigest(defaulted)).toBe(specDigest(template()));
});

test("gives the same digest when the server orders the keys of an env entry differently", () => {
  const ordered = withPod((pod) => {
    firstContainer(pod).env = [{ name: "EXTRA", value: "1" }];
  });
  const reordered = withPod((pod) => {
    firstContainer(pod).env = [{ value: "1", name: "EXTRA" }];
  });

  expect(specDigest(reordered)).toBe(specDigest(ordered));
});

test.each([
  [
    "args",
    (pod: Pod) => (firstContainer(pod).args = ["kore-backup", "--databases"]),
  ],
  ["command", (pod: Pod) => (firstContainer(pod).command = ["/bin/sh"])],
  [
    "env",
    (pod: Pod) => (firstContainer(pod).env = [{ name: "EXTRA", value: "1" }]),
  ],
  [
    "volumes",
    (pod: Pod) => (pod.volumes = [{ name: "host", hostPath: { path: "/" } }]),
  ],
  [
    "image",
    (pod: Pod) =>
      (firstContainer(pod).image =
        `ghcr.io/example/other@sha256:${"c".repeat(64)}`),
  ],
  ["service account", (pod: Pod) => (pod.serviceAccountName = "default")],
])("gives another digest when the %s of the pod changes", (_field, change) => {
  expect(specDigest(withPod(change))).not.toBe(specDigest(template()));
});
