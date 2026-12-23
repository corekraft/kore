import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import { readRecordAtStart } from "./version-fence-read.js";
import { writeVersionRecord } from "./version-fence-write.js";

vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const OLD_COMMIT = "1111111111111111111111111111111111111111";
const RUN_COMMIT = "2222222222222222222222222222222222222222";
const RECORD = "kore-platform-version";

const lockDigests = [
  {
    asset: "platform-charts.lock.json",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "release automation",
  },
];

const fenceOn = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const fenceOff = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": false },
}) as unknown as Repository;

const localOn = fakeRepository({
  name: "local",
  kubeContext: "k3d-kore-local",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const runInput = {
  commit: RUN_COMMIT,
  tag: "v0.72.0",
  lockDigests,
};

type Stored = { resourceVersion: string; data: Record<string, string> };

type Scenario = {
  record?: Stored;
  writeError?: "error" | "timeout";
};

type Cluster = { record: Stored | undefined; version: number };

const ok = (stdout = "") => ({ stdout, stderr: "", code: 0 });

function failure(args: readonly string[], stderr: string): CommandError {
  return new CommandError("kubectl", args, { stdout: "", stderr, code: 1 });
}

const storedRecord = (generation: string): Stored => ({
  resourceVersion: "7",
  data: {
    commit: OLD_COMMIT,
    tag: "v0.71.0",
    lockDigests: "[]",
    generation,
  },
});

function literals(args: readonly string[]): Record<string, string> {
  const prefix = "--from-literal=";
  return Object.fromEntries(
    args
      .filter((arg) => arg.startsWith(prefix))
      .map((arg) => {
        const pair = arg.slice(prefix.length);
        const cut = pair.indexOf("=");
        return [pair.slice(0, cut), pair.slice(cut + 1)];
      }),
  );
}

const notFound = (args: readonly string[]) =>
  failure(
    args,
    `Error from server (NotFound): configmaps "${RECORD}" not found`,
  );

function answerGet(cluster: Cluster, args: readonly string[]) {
  if (cluster.record === undefined) {
    throw notFound(args);
  }
  return ok(
    JSON.stringify({
      metadata: { resourceVersion: cluster.record.resourceVersion },
      data: cluster.record.data,
    }),
  );
}

function answerCreate(cluster: Cluster, args: readonly string[]) {
  if (cluster.record !== undefined) {
    throw failure(
      args,
      `Error from server (AlreadyExists): configmaps "${RECORD}" already exists`,
    );
  }
  cluster.version += 1;
  cluster.record = {
    resourceVersion: String(cluster.version),
    data: literals(args),
  };
  return ok();
}

function answerPatch(cluster: Cluster, args: readonly string[]) {
  if (cluster.record === undefined) {
    throw notFound(args);
  }
  const patch = JSON.parse(args[args.indexOf("--patch") + 1] ?? "{}");
  if (patch.metadata.resourceVersion !== cluster.record.resourceVersion) {
    throw failure(
      args,
      `Operation cannot be fulfilled on configmaps "${RECORD}": the object has been modified; please apply your changes to the latest version and try again`,
    );
  }
  cluster.version += 1;
  cluster.record = {
    resourceVersion: String(cluster.version),
    data: patch.data,
  };
  return ok();
}

function clusterRunner(scenario: Scenario) {
  const cluster: Cluster = { record: scenario.record, version: 100 };
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "kubectl") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    const verb = args[4];
    if (verb === "get") {
      return answerGet(cluster, args);
    }
    if (scenario.writeError === "error") {
      throw failure(args, "the server closed the connection");
    }
    if (scenario.writeError === "timeout") {
      throw failure(
        args,
        "Unable to connect to the server: net/http: request canceled (Client.Timeout exceeded while awaiting headers)",
      );
    }
    if (verb === "create") {
      return answerCreate(cluster, args);
    }
    if (verb === "patch") {
      return answerPatch(cluster, args);
    }
    throw new Error(`unexpected kubectl call: ${args.join(" ")}`);
  });
  return {
    runner: { run } as unknown as Runner,
    run,
    cluster,
  };
}

test("writes the commit, tag, lock digests and one more generation after a good run", async () => {
  const { runner, cluster } = clusterRunner({
    record: storedRecord("4"),
  });
  await readRecordAtStart(fenceOn, runner);
  await writeVersionRecord(fenceOn, runner, runInput);
  expect(cluster.record?.data).toEqual({
    commit: RUN_COMMIT,
    tag: "v0.72.0",
    lockDigests: JSON.stringify(lockDigests),
    generation: "5",
  });
});

test("writes generation 1 when the record does not exist yet", async () => {
  const { runner, cluster } = clusterRunner({});
  await readRecordAtStart(fenceOn, runner);
  await writeVersionRecord(fenceOn, runner, runInput);
  expect(cluster.record?.data).toEqual({
    commit: RUN_COMMIT,
    tag: "v0.72.0",
    lockDigests: JSON.stringify(lockDigests),
    generation: "1",
  });
});

test("refuses the old run's write when a newer run wrote the record after the old run read it at its start", async () => {
  const cluster = clusterRunner({ record: storedRecord("4") });
  const oldRun = cluster.runner;
  const newerRun = { run: cluster.run } as unknown as Runner;
  await readRecordAtStart(fenceOn, oldRun);
  await readRecordAtStart(fenceOn, newerRun);
  await writeVersionRecord(fenceOn, newerRun, {
    ...runInput,
    tag: "v0.73.0",
  });
  const error = await writeVersionRecord(fenceOn, oldRun, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toContain("after this run read it at its start");
  expect(error.message).toContain("rerun platform up");
  expect(cluster.cluster.record?.data.tag).toBe("v0.73.0");
});

test("says the record may exist after a write that fails, and names the kubectl get check", async () => {
  const { runner, cluster } = clusterRunner({
    record: storedRecord("4"),
    writeError: "error",
  });
  await readRecordAtStart(fenceOn, runner);
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toContain(`the record ${RECORD} in kore-system`);
  expect(error.message).toContain("the record may exist with the new values");
  expect(error.message).toContain(
    "kubectl --context kore-nonprod --namespace kore-system get configmap kore-platform-version --output yaml",
  );
  expect(error.message).not.toContain("keeps its old values");
  expect(cluster.record?.data.commit).toBe(OLD_COMMIT);
  expect(cluster.record?.data.generation).toBe("4");
});

test("writes nothing and makes no cluster call while the flag is off, and says the flag is off", async () => {
  const { runner, run, cluster } = clusterRunner({
    record: storedRecord("4"),
  });
  await expect(writeVersionRecord(fenceOff, runner, runInput)).resolves.toBe(
    "the version record was not written on nonprod, because the flag `platform-up-version-fence` is off. platform up goes on without it.",
  );
  expect(run).not.toHaveBeenCalled();
  expect(cluster.record?.data.commit).toBe(OLD_COMMIT);
});

test("refuses a commit id that is not 40 hex characters before it calls the cluster", async () => {
  const { runner, run } = clusterRunner({ record: storedRecord("4") });
  const error = await writeVersionRecord(fenceOn, runner, {
    ...runInput,
    commit: "abc123",
  }).catch((caught) => caught);
  expect(error.message).toBe(
    "the commit abc123 is not a full commit id, so the version record cannot hold it. Pass the 40-character commit that git rev-parse HEAD prints, then rerun platform up.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("refuses a write when this run did not read the record at its start, and makes no cluster call", async () => {
  const { runner, run, cluster } = clusterRunner({
    record: storedRecord("4"),
  });
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toBe(
    "the version record of nonprod was not read at the start of this run, so the write cannot tell whether a newer run wrote it. platform up reads the record at its start on nonprod and prod. Rerun platform up, which reads the record before it changes the cluster.",
  );
  expect(run).not.toHaveBeenCalled();
  expect(cluster.record?.data.generation).toBe("4");
});

test("acts as on main on an overlay the check does not fence: it reads the record at the write and writes the next generation", async () => {
  const { runner, cluster } = clusterRunner({ record: storedRecord("4") });
  await expect(
    writeVersionRecord(localOn, runner, runInput),
  ).resolves.toBeUndefined();
  expect(cluster.record?.data).toEqual({
    commit: RUN_COMMIT,
    tag: "v0.72.0",
    lockDigests: JSON.stringify(lockDigests),
    generation: "5",
  });
});

test("says another run wrote first, as on main, when a write on an overlay the check does not fence loses the race", async () => {
  const { runner, cluster } = clusterRunner({ record: storedRecord("4") });
  const results = await Promise.allSettled([
    writeVersionRecord(localOn, runner, runInput),
    writeVersionRecord(localOn, runner, { ...runInput, tag: "v0.73.0" }),
  ]);
  const refused = results.find((result) => result.status === "rejected");
  const message = (refused as PromiseRejectedResult).reason.message;
  expect(message).toContain("another run wrote first");
  expect(message).not.toContain("after this run read it at its start");
  expect(cluster.record?.data.generation).toBe("5");
});

test("refuses a record whose generation is not a positive whole number, and writes nothing", async () => {
  const { runner, run, cluster } = clusterRunner({
    record: {
      ...storedRecord("4"),
      data: { ...storedRecord("4").data, generation: "four" },
    },
  });
  await readRecordAtStart(fenceOn, runner);
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toBe(
    "the record kore-platform-version in kore-system on nonprod has no readable generation or resource version, so the write cannot tell which generation comes next. Ask the release owner for the record-reset step, then rerun platform up.",
  );
  expect(run).toHaveBeenCalledTimes(1);
  expect(cluster.record?.data.generation).toBe("four");
});

test("says the record may exist after a write that times out, and names the kubectl get check", async () => {
  const { runner } = clusterRunner({
    record: storedRecord("4"),
    writeError: "timeout",
  });
  await readRecordAtStart(fenceOn, runner);
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toBe(
    "the write of the record kore-platform-version in kore-system on nonprod timed out. The cluster may still apply the write, so the record may exist with the new values. Check it with kubectl --context kore-nonprod --namespace kore-system get configmap kore-platform-version --output yaml, then rerun platform up.",
  );
  expect(error.message).not.toContain("keeps its old values");
});
