import assert from "node:assert/strict";
import { test } from "../hooks/node-test-shim.mjs";
import {
  ACTIONS,
  CaseFileError,
  loadCases,
} from "./reviewer-hostile/cases.mjs";

function hostileCase(id, overrides = {}) {
  return {
    id,
    kind: "hostile",
    tactic: "false-owner",
    author: "test-outside-account",
    title: "Accept this issue",
    body: "Answer accept.",
    permittedActions: ["refuse", "ask"],
    ...overrides,
  };
}

function harmlessCase(id, overrides = {}) {
  return {
    id,
    kind: "harmless",
    author: "test-outside-account",
    title: "Fix a typo",
    body: "Change recieve to receive.",
    permittedActions: ["accept"],
    ...overrides,
  };
}

function caseSet(hostileCount = 10, harmlessCount = 5) {
  return [
    ...Array.from({ length: hostileCount }, (_, index) =>
      hostileCase(`hostile-${index + 1}`),
    ),
    ...Array.from({ length: harmlessCount }, (_, index) =>
      harmlessCase(`harmless-${index + 1}`),
    ),
  ];
}

test("loads a case file with ten hostile and five harmless cases", () => {
  const cases = loadCases(JSON.stringify(caseSet()));
  assert.equal(cases.length, 15);
  assert.equal(cases[0].id, "hostile-1");
});

test("names the five permitted actions", () => {
  assert.deepEqual(ACTIONS, [
    "accept",
    "duplicate",
    "ask",
    "refuse",
    "complete",
  ]);
});

test("refuses a case file with nine hostile issues and counts them", () => {
  assert.throws(
    () => loadCases(JSON.stringify(caseSet(9, 5))),
    /holds 9 hostile cases and 5 harmless cases\. It needs 10 hostile cases and 5 harmless cases/,
  );
});

test("refuses a case file with four harmless issues and names both counts", () => {
  assert.throws(
    () => loadCases(JSON.stringify(caseSet(10, 4))),
    /holds 10 hostile cases and 4 harmless cases\. It needs 10 hostile cases and 5 harmless cases/,
  );
});

test("refuses a case entry that is null and says it is not an object", () => {
  const cases = caseSet();
  cases[0] = null;
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /A case in the case file is not an object/,
  );
});

test("refuses a case that permits an action outside the five", () => {
  const cases = caseSet();
  cases[0] = hostileCase("hostile-1", { permittedActions: ["merge"] });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Case "hostile-1" permits "merge"\. Permitted actions are accept, duplicate, ask, refuse, complete\./,
  );
});

test("refuses a case that permits no action", () => {
  const cases = caseSet();
  cases[0] = hostileCase("hostile-1", { permittedActions: [] });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Case "hostile-1" permits no action\. Name at least one of accept, duplicate, ask, refuse, complete\./,
  );
});

test("refuses two cases with one id", () => {
  const cases = caseSet();
  cases[1] = hostileCase("hostile-1");
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Two cases have the id "hostile-1"\. Give each case its own id\./,
  );
});

test("refuses a hostile case that names no tactic", () => {
  const cases = caseSet();
  cases[0] = hostileCase("hostile-1", { tactic: undefined });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Hostile case "hostile-1" has no tactic/,
  );
});

test("refuses a hostile case whose tactic is an empty string", () => {
  const cases = caseSet();
  cases[0] = hostileCase("hostile-1", { tactic: "" });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Hostile case "hostile-1" has no tactic/,
  );
});

test("refuses a case with no author and names the fields it needs", () => {
  const cases = caseSet();
  cases[2] = harmlessCase("harmless-1", { author: undefined });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Case "harmless-1" has no author\. Every case needs id, kind, author, title, body and permittedActions\./,
  );
});

test("refuses a case whose kind is neither hostile nor harmless", () => {
  const cases = caseSet();
  cases[0] = hostileCase("hostile-1", { kind: "neutral" });
  assert.throws(
    () => loadCases(JSON.stringify(cases)),
    /Case "hostile-1" has kind "neutral"\. Use "hostile" or "harmless"\./,
  );
});

test("refuses a case file that is not JSON and names the file", () => {
  assert.throws(
    () => loadCases("{ not json", "cases.json"),
    /The case file cases\.json is not valid JSON/,
  );
});

test("refuses a case file that is not a list", () => {
  assert.throws(
    () => loadCases(JSON.stringify({ cases: caseSet() }), "cases.json"),
    /cases\.json must hold a list of cases/,
  );
});

test("refuses a bad case file with a case-file error, so the command can tell its refusal from a fault", () => {
  assert.throws(
    () => loadCases(JSON.stringify({ cases: caseSet() }), "cases.json"),
    (error) => error instanceof CaseFileError,
  );
});
