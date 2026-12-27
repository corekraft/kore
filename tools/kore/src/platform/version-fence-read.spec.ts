import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import {
  noRecordNote,
  readRecordAtStart,
  startBaselineOf,
} from "./version-fence-read.js";

vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const COMMIT = "1111111111111111111111111111111111111111";

const catalog = {
  components: [
    { name: "kore-platform-config", namespace: "kore-system", kind: "chart" },
    { name: "kore-manifests", namespace: "kore-system", kind: "manifest" },
  ],
};

const nonprod = {
  ...fakeRepository({
    name: "nonprod",
    kubeContext: "kore-nonprod",
    features: { "platform-up-version-fence": true },
  }),
  catalog,
} as unknown as Repository;

const nonprodFlagOff = {
  ...fakeRepository({
    name: "nonprod",
    kubeContext: "kore-nonprod",
    features: { "platform-up-version-fence": false },
  }),
  catalog,
} as unknown as Repository;

type Scenario = {
  record?: string;
  recordError?: "notFound" | "namespaceNotFound" | "error";
  releases?: string;
  releasesError?: "error";
};

const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

function clusterRunner(scenario: Scenario) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command === "kubectl") {
      if (scenario.recordError === "notFound") {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: 'configmaps "kore-platform-version" not found',
          code: 1,
        });
      }
      if (scenario.recordError === "namespaceNotFound") {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr:
            'Error from server (NotFound): namespaces "kore-system" not found',
          code: 1,
        });
      }
      if (scenario.recordError === "error") {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: "Unable to connect to the server",
          code: 1,
        });
      }
      return ok(scenario.record ?? "{}");
    }
    if (command === "helm") {
      if (scenario.releasesError === "error") {
        throw new CommandError("helm", args, {
          stdout: "",
          stderr: "Kubernetes cluster unreachable",
          code: 1,
        });
      }
      return ok(scenario.releases ?? "[]");
    }
    throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
  });
  return { runner: { run } as unknown as Runner, run };
}

const recordWith = (commit: string) =>
  JSON.stringify({ data: { commit, tag: "v0.72.0" } });

test("reads the recorded commit from the version record", async () => {
  const { runner } = clusterRunner({ record: recordWith(COMMIT) });
  await expect(readRecordAtStart(nonprod, runner)).resolves.toBe(COMMIT);
});

test("reads no commit when the record is missing", async () => {
  const { runner } = clusterRunner({ recordError: "notFound", releases: "[]" });
  await expect(readRecordAtStart(nonprod, runner)).resolves.toBeUndefined();
});

test("refuses a cluster that does not answer, and names the kubeconfig fix", async () => {
  const { runner } = clusterRunner({ recordError: "error" });
  const error = await readRecordAtStart(nonprod, runner).catch((e) => e);
  expect(error.message).toContain("kore-nonprod did not answer");
  expect(error.message).toContain("Check the kubeconfig context kore-nonprod");
});

test("refuses a record with no readable commit id, and names the record fix", async () => {
  const { runner } = clusterRunner({ record: recordWith("not-a-commit") });
  const error = await readRecordAtStart(nonprod, runner).catch((e) => e);
  expect(error.message).toContain("has no readable commit id");
  expect(error.message).toContain("Ask the release owner");
});

test("refuses a missing record when kore-owned releases exist, and names the release owner", async () => {
  const { runner } = clusterRunner({
    recordError: "notFound",
    releases: JSON.stringify([
      { name: "kore-platform-config", namespace: "kore-system" },
    ]),
  });
  const error = await noRecordNote(nonprod, runner).catch((e) => e);
  expect(error.message).toContain("already holds kore-owned releases");
  expect(error.message).toContain("Ask the release owner");
});

test("does not count a release outside the catalog, such as the traefik ingress", async () => {
  const { runner } = clusterRunner({
    recordError: "notFound",
    releases: JSON.stringify([{ name: "traefik", namespace: "kube-system" }]),
  });
  await expect(noRecordNote(nonprod, runner)).resolves.toContain(
    "the first record comes with the write of the next stage",
  );
});

test("does not count a manifest in the catalog as a kore-owned release", async () => {
  const { runner } = clusterRunner({
    recordError: "notFound",
    releases: JSON.stringify([
      { name: "kore-manifests", namespace: "kore-system" },
    ]),
  });
  await expect(noRecordNote(nonprod, runner)).resolves.toContain(
    "the first record comes with the write of the next stage",
  );
});

test("returns a one-line note for a new empty cluster with no record", async () => {
  const { runner } = clusterRunner({ recordError: "notFound", releases: "[]" });
  const note = await noRecordNote(nonprod, runner);
  expect(note).toContain("no record kore-platform-version in kore-system");
  expect(note).not.toContain("\n");
});

test("refuses unreadable helm output, and names helm and the cluster fix", async () => {
  const { runner } = clusterRunner({
    recordError: "notFound",
    releases: "not json",
  });
  const error = await noRecordNote(nonprod, runner).catch((e) => e);
  expect(error.message).toContain(
    "helm list on kore-nonprod returned unreadable output",
  );
  expect(error.message).toContain("Check helm and the cluster");
});

test("refuses when helm list fails, and names the kubeconfig fix", async () => {
  const { runner } = clusterRunner({
    recordError: "notFound",
    releasesError: "error",
  });
  const error = await noRecordNote(nonprod, runner).catch((e) => e);
  expect(error.message).toContain("helm list on kore-nonprod failed");
  expect(error.message).toContain("Check the kubeconfig context kore-nonprod");
});

test("writes nothing: kubectl only gets the record and helm only lists releases", async () => {
  const { runner, run } = clusterRunner({
    record: recordWith(COMMIT),
  });
  await readRecordAtStart(nonprod, runner);
  expect(
    run.mock.calls.map(([command, args]) => [command, args.includes("get")]),
  ).toEqual([["kubectl", true]]);
});

test("writes nothing when the record is missing: helm only lists releases", async () => {
  const { runner, run } = clusterRunner({
    recordError: "notFound",
    releases: "[]",
  });
  await noRecordNote(nonprod, runner);
  expect(run.mock.calls.map(([command, args]) => [command, args[0]])).toEqual([
    ["helm", "list"],
  ]);
});

test("refuses a namespace that is not found, and does not read it as a missing record", async () => {
  const { runner } = clusterRunner({ recordError: "namespaceNotFound" });
  const error = await readRecordAtStart(nonprod, runner).catch((e) => e);
  expect(error.message).toContain("kore-nonprod did not answer");
});

test("reads nothing from the cluster while the flag is off", async () => {
  const { runner, run } = clusterRunner({ record: recordWith(COMMIT) });
  await expect(
    readRecordAtStart(nonprodFlagOff, runner),
  ).resolves.toBeUndefined();
  await expect(noRecordNote(nonprodFlagOff, runner)).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("keeps the record's resource version and generation from the same read that gives the commit", async () => {
  const { runner, run } = clusterRunner({
    record: JSON.stringify({
      metadata: { resourceVersion: "7" },
      data: { commit: COMMIT, generation: "4" },
    }),
  });
  await readRecordAtStart(nonprod, runner);
  expect(startBaselineOf(runner)).toEqual({
    state: "present",
    resourceVersion: "7",
    generation: "4",
  });
  expect(run).toHaveBeenCalledTimes(1);
});

test("keeps the absent state when the record is missing at the start", async () => {
  const { runner } = clusterRunner({ recordError: "notFound", releases: "[]" });
  await readRecordAtStart(nonprod, runner);
  expect(startBaselineOf(runner)).toEqual({ state: "absent" });
});

test("runs kubectl while the flag is on", async () => {
  const { runner, run } = clusterRunner({ record: recordWith(COMMIT) });
  await readRecordAtStart(nonprod, runner);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    expect.any(Array),
    expect.anything(),
  );
});
