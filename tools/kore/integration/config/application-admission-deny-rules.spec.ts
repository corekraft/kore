import { expect, test } from "vitest";
import {
  denyCoverageErrors,
  denyRuleCoverage,
  denyRules,
} from "./application-admission-deny-support.js";

const fixtureFile = "infra/policies/gatekeeper/constraints/fixture.yaml";
const fixtureValues =
  "infra/environments/common/values/gatekeeper-admission-deny.yaml";
const fixtureExempt = ["kube-system", "kore-system"];
const fixtureRule = "KoreFixtureRule deny-fixture-rule";

function fixtureConstraint(...specLines: string[]): string {
  return [
    "apiVersion: constraints.gatekeeper.sh/v1beta1",
    "kind: KoreFixtureRule",
    "metadata: { name: deny-fixture-rule }",
    "spec:",
    ...specLines,
  ].join("\n");
}

function fixtureCoverage(text: string, exempt = fixtureExempt) {
  return denyRuleCoverage(denyRules(fixtureFile, text), exempt);
}

test("finds a deny rule that names an exempt namespace in its match", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: [kube-system]",
  );

  expect(fixtureCoverage(text)).toEqual([
    { file: fixtureFile, rule: fixtureRule, namespace: "kube-system" },
  ]);
});

test("treats a rule with no enforcementAction as deny", () => {
  const text = fixtureConstraint("  match:", "    namespaces: [kore-system]");

  expect(fixtureCoverage(text)).toEqual([
    { file: fixtureFile, rule: fixtureRule, namespace: "kore-system" },
  ]);
});

test("covers every exempt namespace of a deny rule whose namespace list is empty", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: []",
  );

  expect(fixtureCoverage(text).map(({ namespace }) => namespace)).toEqual([
    "kube-system",
    "kore-system",
  ]);
});

test("covers every exempt namespace of a deny rule that names no namespace", () => {
  const text = fixtureConstraint("  enforcementAction: deny");

  expect(fixtureCoverage(text).map(({ namespace }) => namespace)).toEqual([
    "kube-system",
    "kore-system",
  ]);
});

test("covers an exempt namespace that a wildcard in the rule's match names", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    '    namespaces: ["kube-*"]',
  );

  expect(fixtureCoverage(text)).toEqual([
    { file: fixtureFile, rule: fixtureRule, namespace: "kube-system" },
  ]);
});

test("a wildcard between two names matches only the namespaces that hold both, in order", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    '    namespaces: ["kube-*-system"]',
  );

  expect(
    fixtureCoverage(text, [
      "kube-x-system",
      "kube-system",
      "system-kube-x",
    ]).map(({ namespace }) => namespace),
  ).toEqual(["kube-x-system"]);
});

test("a wildcard in the rule's exclusions leaves out each exempt namespace it names", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    '    excludedNamespaces: ["kube-*"]',
  );

  expect(fixtureCoverage(text)).toEqual([
    { file: fixtureFile, rule: fixtureRule, namespace: "kore-system" },
  ]);
});

test("ignores a dryrun rule that covers an exempt namespace", () => {
  const text = fixtureConstraint(
    "  enforcementAction: dryrun",
    "  match:",
    "    namespaces: [kube-system]",
  );

  expect(fixtureCoverage(text)).toEqual([]);
});

test("ignores a deny rule that excludes the exempt namespace", () => {
  const text = fixtureConstraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: [kube-system]",
    "    excludedNamespaces: [kube-system]",
  );

  expect(fixtureCoverage(text)).toEqual([]);
});

test("ignores a document that is not a Gatekeeper constraint", () => {
  const text = [
    "apiVersion: templates.gatekeeper.sh/v1",
    "kind: ConstraintTemplate",
    "metadata: { name: fixture-template }",
    "spec: {}",
  ].join("\n");

  expect(fixtureCoverage(text)).toEqual([]);
});

test("refuses a file that is not valid YAML, and names the file", () => {
  expect(() => denyRules(fixtureFile, "spec: [")).toThrow(fixtureFile);
});

test("the failure names the rule, its file and the exempt namespace it covers", () => {
  const text = fixtureConstraint("  enforcementAction: deny");
  const message = denyCoverageErrors(
    fixtureCoverage(text, ["kube-system"]),
    fixtureValues,
  ).join("\n");

  expect(message).toContain(fixtureRule);
  expect(message).toContain(fixtureFile);
  expect(message).toContain("kube-system");
  expect(message).toContain(fixtureValues);
});
