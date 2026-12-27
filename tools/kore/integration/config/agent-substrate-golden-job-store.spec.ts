import { expect, test } from "vitest";
import { atStore, run } from "./agent-substrate-golden-job-support.js";

test("says to check the store pod when it cannot reach the store", async () => {
  await expect(
    run("record", (url) => url.host === "10.43.7.7:8333"),
  ).rejects.toThrow(
    /at 10\.43\.7\.7:8333 \(ETIMEDOUT\)\. Check that the pod of ate-golden-store is ready\. Then run the Job again\./,
  );
});

test("records the digest when the store refuses the first connection and then answers", async () => {
  const waits: number[] = [];
  let refusals = 1;
  const { written } = await run(
    "record",
    (url) => atStore(url) && refusals-- > 0,
    "ECONNREFUSED",
    waits,
  );
  expect(written).toHaveLength(1);
  expect(waits).toEqual([2000]);
});

test("stops after five tries at a store that refuses each connection, and names them", async () => {
  const waits: number[] = [];
  await expect(run("verify", atStore, "ECONNREFUSED", waits)).rejects.toThrow(
    /at 10\.43\.7\.7:8333 \(ECONNREFUSED, 5 tries\)\. Check that the pod of ate-golden-store is ready\. Then run the Job again\./,
  );
  expect(waits).toEqual([2000, 2000, 2000, 2000]);
});

test("stops before five tries when the refusals take longer than the time limit", async () => {
  const waits: number[] = [];
  await expect(
    run("record", atStore, "ECONNREFUSED", waits, { slow: 6000 }),
  ).rejects.toThrow(/\(ECONNREFUSED, 2 tries\)/);
  expect(waits).toEqual([2000]);
});

test("does not try again when a digest is different", async () => {
  const { written } = await run("record");
  const held = {
    "digests.json": written[0]!.data["digests.json"]!.replace(
      /"sha256":"[0-9a-f]{4}/,
      '"sha256":"zzzz',
    ),
  };
  const waits: number[] = [];
  const { outcome, asked } = await run("verify", undefined, "", waits, {
    held,
  });
  expect(outcome.lines.at(-1)).toBe("result different");
  expect(new Set(asked).size).toBe(asked.length);
  expect(waits).toEqual([]);
});

test("does not try the store again after another error", async () => {
  const waits: number[] = [];
  await expect(run("record", atStore, "ETIMEDOUT", waits)).rejects.toThrow(
    /\(ETIMEDOUT\)/,
  );
  expect(waits).toEqual([]);
});

test("prints one line for each try after a refused connection, with its number and the store", async () => {
  let refusals = 2;
  const { printed } = await run(
    "record",
    (url) => atStore(url) && refusals-- > 0,
    "ECONNREFUSED",
  );
  expect(printed).toEqual([
    "Try 1 of 5: the store at 10.43.7.7:8333 refused the connection (ECONNREFUSED). The Job tries again.",
    "Try 2 of 5: the store at 10.43.7.7:8333 refused the connection (ECONNREFUSED). The Job tries again.",
  ]);
});

test("prints nothing when the store answers at the first try", async () => {
  expect((await run("record")).printed).toEqual([]);
});
