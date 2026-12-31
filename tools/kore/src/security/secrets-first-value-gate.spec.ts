import { expect, test, vi } from "vitest";
import {
  describeMissingFacts,
  firstValueMissing,
  noFirstValueFacts,
  type FirstValueFact,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";

test("words a refused delete as nothing deleted, and keeps the write wording for a write", () => {
  const missing: FirstValueFact[] = ["snapshotJobRan"];
  expect(describeMissingFacts(missing)).toMatch(
    /^The first application value of this environment waits for facts that the record does not show: `snapshotJobRan`/,
  );
  expect(describeMissingFacts(missing, "delete")).toMatch(
    /^Nothing was deleted\. The first application value of this environment waits for facts that the record does not show: `snapshotJobRan`/,
  );
});

function portReturning(facts: Record<string, boolean>): FirstValueFactsPort {
  return { read: vi.fn(async () => facts) } as FirstValueFactsPort;
}

test("names each fact that the record does not show, and no other", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "kore-nonprod")).toEqual([
    "snapshotJobRan",
  ]);
});

test("names no fact when all three facts hold", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "kore-nonprod")).toEqual([]);
});

test("counts a fact that the record holds as false as missing", async () => {
  const port = portReturning({
    restoreDrillPassed: false,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "kore-nonprod")).toEqual([
    "restoreDrillPassed",
  ]);
});

test("says that no source of a missing fact exists yet, and never asks the caller to record a fact", () => {
  const message = describeMissingFacts(["snapshotJobRan"]);
  expect(message).toContain("`snapshotJobRan`");
  expect(message).toContain("No source of these facts exists yet");
  expect(message).toContain("https://github.com/corekraft/kore/issues/1659");
  expect(message).not.toContain("Record");
});

test("the stub gives no fact, so the gate names all three facts as missing", async () => {
  expect(await firstValueMissing(noFirstValueFacts, "kore-nonprod")).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("passes the environment to the port, so it reads the facts of that environment only", async () => {
  const read = vi.fn(async () => ({}));
  await firstValueMissing({ read }, "kore-local");
  expect(read).toHaveBeenCalledWith("kore-local");
});
