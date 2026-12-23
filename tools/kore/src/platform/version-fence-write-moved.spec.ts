import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  clusterRunner,
  fenceOn,
  RECORD,
  runInput,
  storedRecord,
} from "./version-fence-cluster-support.js";
import { readRecordAtStart } from "./version-fence-read.js";
import { writeVersionRecord } from "./version-fence-write.js";

vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const MOVED = "after this run read it at its start";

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
  expect(error.message).toContain(MOVED);
  expect(error.message).toContain("rerun platform up");
  expect(cluster.cluster.record?.data.tag).toBe("v0.73.0");
});

test("refuses the old run's write when the record went away after the old run read it at its start", async () => {
  const { runner, cluster } = clusterRunner({ record: storedRecord("4") });
  await readRecordAtStart(fenceOn, runner);
  cluster.record = undefined;
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toContain(MOVED);
  expect(cluster.record).toBeUndefined();
});

test("refuses the run that loses the race, and says the record changed after the run read it at its start", async () => {
  const { runner, cluster } = clusterRunner({ record: storedRecord("4") });
  await readRecordAtStart(fenceOn, runner);
  const results = await Promise.allSettled([
    writeVersionRecord(fenceOn, runner, runInput),
    writeVersionRecord(fenceOn, runner, { ...runInput, tag: "v0.73.0" }),
  ]);
  const refused = results.filter((result) => result.status === "rejected");
  expect(refused).toHaveLength(1);
  const message = (refused[0] as PromiseRejectedResult).reason.message;
  expect(message).toContain(`the record ${RECORD} in kore-system`);
  expect(message).toContain(MOVED);
  expect(cluster.record?.data.generation).toBe("5");
});

test("refuses the run whose create loses the race, and says the record appeared after the run read it at its start", async () => {
  const { runner, cluster } = clusterRunner({});
  await readRecordAtStart(fenceOn, runner);
  const results = await Promise.allSettled([
    writeVersionRecord(fenceOn, runner, runInput),
    writeVersionRecord(fenceOn, runner, { ...runInput, tag: "v0.73.0" }),
  ]);
  const refused = results.filter((result) => result.status === "rejected");
  expect(refused).toHaveLength(1);
  const message = (refused[0] as PromiseRejectedResult).reason.message;
  expect(message).toContain(`the record ${RECORD} in kore-system`);
  expect(message).toContain(MOVED);
  expect(cluster.record?.data.generation).toBe("1");
});

test("refuses a write when this run did not read the record at its start, and makes no cluster call", async () => {
  const { runner, run, cluster } = clusterRunner({ record: storedRecord("4") });
  const error = await writeVersionRecord(fenceOn, runner, runInput).catch(
    (caught) => caught,
  );
  expect(error.message).toBe(
    "the version record of nonprod was not read at the start of this run, so the write cannot tell whether a newer run wrote it. platform up reads the record at its start on nonprod and prod. Rerun platform up, which reads the record before it changes the cluster.",
  );
  expect(run).not.toHaveBeenCalled();
  expect(cluster.record?.data.generation).toBe("4");
});
