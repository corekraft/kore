import { expect, test, vi } from "vitest";
import {
  checkDrillValueHash,
  describeDrillValueRefusal,
  drillValueSha256,
  noDrillValueHash,
  type DrillValueHashPort,
} from "./secrets-drill-value-hash.js";

const value = "made-up-drill-value-4b1c";
const otherValue = "made-up-drill-value-9e2d";
const environment = "kore-nonprod";

function storeHolding(answer: string | undefined): DrillValueHashPort {
  return { read: vi.fn(async () => answer) };
}

test("passes a value only when the store gives the SHA-256 of that value", async () => {
  const port = storeHolding(drillValueSha256(value));
  expect(await checkDrillValueHash(port, environment, value)).toBe("matches");
});

test("refuses a value whose SHA-256 differs from the hash that the store gives", async () => {
  const port = storeHolding(drillValueSha256(otherValue));
  expect(await checkDrillValueHash(port, environment, value)).toBe("mismatch");
});

test("counts the stub's missing answer as missing, so the check refuses", async () => {
  expect(await checkDrillValueHash(noDrillValueHash, environment, value)).toBe(
    "missing",
  );
});

test("counts an empty answer as missing, so the check refuses", async () => {
  expect(await checkDrillValueHash(storeHolding(""), environment, value)).toBe(
    "missing",
  );
});

test("counts an unreadable store as missing, so the check refuses", async () => {
  const port: DrillValueHashPort = {
    read: vi.fn(async () => {
      throw new Error("the store did not answer");
    }),
  };
  expect(await checkDrillValueHash(port, environment, value)).toBe("missing");
});

test("asks the store for the hash of this environment at each check, and never reuses an answer", async () => {
  const port = storeHolding(drillValueSha256(value));
  await checkDrillValueHash(port, environment, value);
  await checkDrillValueHash(port, environment, value);
  expect(port.read).toHaveBeenCalledTimes(2);
  expect(port.read).toHaveBeenCalledWith(environment);
});

test("words a missing hash and a mismatch apart, and shows no hash in either", () => {
  const missing = describeDrillValueRefusal("missing");
  const mismatch = describeDrillValueRefusal("mismatch");
  expect(missing).not.toBe(mismatch);
  expect(missing).toContain("SHA-256");
  expect(missing).toContain("https://github.com/corekraft/kore/issues/6369");
  expect(mismatch).toContain("SHA-256");
  expect(`${missing} ${mismatch}`).not.toMatch(/[0-9a-f]{64}/);
});
