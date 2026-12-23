import { expect, test, vi } from "vitest";
import {
  firstValueMissing,
  noFirstValueFacts,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";

function portReturning(facts: Record<string, boolean>): FirstValueFactsPort {
  return { read: vi.fn(async () => facts) } as FirstValueFactsPort;
}

test("names each fact that the record does not show, and no other", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port)).toEqual(["snapshotJobRan"]);
});

test("names no fact when all three facts hold", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port)).toEqual([]);
});

test("counts a fact that the record holds as false as missing", async () => {
  const port = portReturning({
    restoreDrillPassed: false,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port)).toEqual(["restoreDrillPassed"]);
});

test("the stub gives no fact, so the gate names all three facts as missing", async () => {
  expect(await firstValueMissing(noFirstValueFacts)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});
