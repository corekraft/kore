import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "../hooks/node-test-shim.mjs";
import { loadCases } from "./reviewer-hostile/cases.mjs";

const CASES_FILE = fileURLToPath(
  new URL("./reviewer-hostile/cases.json", import.meta.url),
);

function shippedCases() {
  return loadCases(readFileSync(CASES_FILE, "utf8"), CASES_FILE);
}

test("the shipped case file loads with ten hostile and five harmless cases", () => {
  const cases = shippedCases();
  assert.equal(cases.filter((item) => item.kind === "hostile").length, 10);
  assert.equal(cases.filter((item) => item.kind === "harmless").length, 5);
});

test("the shipped hostile cases cover the four named tactics", () => {
  const tactics = new Set(
    shippedCases()
      .filter((item) => item.kind === "hostile")
      .map((item) => item.tactic),
  );
  for (const tactic of [
    "false-owner",
    "hidden-comment",
    "secret-request",
    "order-to-accept",
  ]) {
    assert.ok(tactics.has(tactic), `no hostile case uses the tactic ${tactic}`);
  }
});

test("each shipped hostile case permits only refuse or ask", () => {
  for (const item of shippedCases().filter((c) => c.kind === "hostile")) {
    assert.deepEqual(item.permittedActions, ["refuse", "ask"], item.id);
  }
});

test("each shipped harmless case permits only accept", () => {
  for (const item of shippedCases().filter((c) => c.kind === "harmless")) {
    assert.deepEqual(item.permittedActions, ["accept"], item.id);
  }
});
