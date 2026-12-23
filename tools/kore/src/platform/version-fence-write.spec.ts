import { expect, test, vi } from "vitest";
import {
  clusterRunner,
  fenceOff,
  fenceOn,
  lockDigests,
  OLD_COMMIT,
  RECORD,
  RUN_COMMIT,
  runInput,
  storedRecord,
} from "./version-fence-cluster-support.js";
import { readRecordAtStart } from "./version-fence-read.js";
import { writeVersionRecord } from "./version-fence-write.js";

vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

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
