import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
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

const runInput = {
  commit: RUN_COMMIT,
  tag: "v0.72.0",
  lockDigests,
};

type Stored = { resourceVersion: string; data: Record<string, string> };

type Scenario = {
  record?: Stored;
  writeError?: "error";
};

const ok = (stdout = "") => ({ stdout, stderr: "", code: 0 });

function failure(args: readonly string[], stderr: string): CommandError {
  return new CommandError("kubectl", args, { stdout: "", stderr, code: 1 });
}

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

function clusterRunner(scenario: Scenario) {
  const cluster: { record: Stored | undefined; version: number } = {
    record: scenario.record,
    version: 100,
  };
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "kubectl") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    const verb = args[4];
    if (verb === "get") {
      if (cluster.record === undefined) {
        throw failure(
          args,
          `Error from server (NotFound): configmaps "${RECORD}" not found`,
        );
      }
      return ok(
        JSON.stringify({
          metadata: { resourceVersion: cluster.record.resourceVersion },
          data: cluster.record.data,
        }),
      );
    }
    if (scenario.writeError === "error") {
      throw failure(args, "the server closed the connection");
    }
    if (verb === "create") {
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
    if (verb === "patch") {
      const patch = JSON.parse(args[args.indexOf("--patch") + 1] ?? "{}");
      if (patch.metadata.resourceVersion !== cluster.record?.resourceVersion) {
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
    throw new Error(`unexpected kubectl call: ${args.join(" ")}`);
  });
  return {
    runner: { run } as unknown as Runner,
    run,
    cluster,
  };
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

test("writes the commit, tag, lock digests and one more generation after a good run", async () => {
  const { runner, cluster } = clusterRunner({
    record: storedRecord("4"),
  });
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
  await writeVersionRecord(fenceOn, runner, runInput);
  expect(cluster.record?.data).toEqual({
    commit: RUN_COMMIT,
    tag: "v0.72.0",
    lockDigests: JSON.stringify(lockDigests),
    generation: "1",
  });
});

test("leaves the old record when the write fails", async () => {
  const { runner, cluster } = clusterRunner({
    record: storedRecord("4"),
    writeError: "error",
  });
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toContain(`the record ${RECORD} in kore-system`);
  expect(error.message).toContain("keeps its old values");
  expect(cluster.record?.data.commit).toBe(OLD_COMMIT);
  expect(cluster.record?.data.generation).toBe("4");
});

test("refuses the run that loses the race, and says another run wrote first", async () => {
  const { runner, cluster } = clusterRunner({
    record: storedRecord("4"),
  });
  const results = await Promise.allSettled([
    writeVersionRecord(fenceOn, runner, runInput),
    writeVersionRecord(fenceOn, runner, { ...runInput, tag: "v0.73.0" }),
  ]);
  const refused = results.filter((result) => result.status === "rejected");
  expect(refused).toHaveLength(1);
  const message = (refused[0] as PromiseRejectedResult).reason.message;
  expect(message).toContain(`the record ${RECORD} in kore-system`);
  expect(message).toContain("another run wrote first");
  expect(cluster.record?.data.generation).toBe("5");
});

test("refuses the run whose create loses the race, and says another run wrote first", async () => {
  const { runner, cluster } = clusterRunner({});
  const results = await Promise.allSettled([
    writeVersionRecord(fenceOn, runner, runInput),
    writeVersionRecord(fenceOn, runner, { ...runInput, tag: "v0.73.0" }),
  ]);
  const refused = results.filter((result) => result.status === "rejected");
  expect(refused).toHaveLength(1);
  const message = (refused[0] as PromiseRejectedResult).reason.message;
  expect(message).toContain(`the record ${RECORD} in kore-system`);
  expect(message).toContain("another run wrote first");
  expect(cluster.record?.data.generation).toBe("1");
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
