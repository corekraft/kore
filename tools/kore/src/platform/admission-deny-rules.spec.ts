import { expect, test } from "vitest";
import {
  denyCoverageErrors,
  denyRuleCoverage,
  denyRules,
} from "./admission-deny-rules.js";

const file = "infra/policies/gatekeeper/constraints/fixture.yaml";
const valuesFile =
  "infra/environments/common/values/gatekeeper-admission-deny.yaml";
const exempt = ["kube-system", "kore-system"];
const rule = "KoreFixtureRule deny-fixture-rule";

function constraint(...specLines: string[]): string {
  return [
    "apiVersion: constraints.gatekeeper.sh/v1beta1",
    "kind: KoreFixtureRule",
    "metadata: { name: deny-fixture-rule }",
    "spec:",
    ...specLines,
  ].join("\n");
}

function coverageOf(text: string, exemptNamespaces = exempt) {
  return denyRuleCoverage(denyRules(file, text), exemptNamespaces);
}

test("finds a deny rule that names an exempt namespace in its match", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: [kube-system]",
  );

  expect(coverageOf(text)).toEqual([{ file, rule, namespace: "kube-system" }]);
});

test("treats a rule with no enforcementAction as deny", () => {
  const text = constraint("  match:", "    namespaces: [kore-system]");

  expect(coverageOf(text)).toEqual([{ file, rule, namespace: "kore-system" }]);
});

test("covers every exempt namespace of a deny rule whose namespace list is empty", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: []",
  );

  expect(coverageOf(text).map(({ namespace }) => namespace)).toEqual([
    "kube-system",
    "kore-system",
  ]);
});

test("covers every exempt namespace of a deny rule that names no namespace", () => {
  const text = constraint("  enforcementAction: deny");

  expect(coverageOf(text).map(({ namespace }) => namespace)).toEqual([
    "kube-system",
    "kore-system",
  ]);
});

test("covers an exempt namespace that a wildcard in the rule's match names", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    '    namespaces: ["kube-*"]',
  );

  expect(coverageOf(text)).toEqual([{ file, rule, namespace: "kube-system" }]);
});

test("a wildcard between two names matches only the namespaces that hold both, in order", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    '    namespaces: ["kube-*-system"]',
  );

  expect(
    coverageOf(text, ["kube-x-system", "kube-system", "system-kube-x"]).map(
      ({ namespace }) => namespace,
    ),
  ).toEqual(["kube-x-system"]);
});

test("a wildcard in the rule's exclusions leaves out each exempt namespace it names", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    '    excludedNamespaces: ["kube-*"]',
  );

  expect(coverageOf(text)).toEqual([{ file, rule, namespace: "kore-system" }]);
});

test("ignores a dryrun rule that covers an exempt namespace", () => {
  const text = constraint(
    "  enforcementAction: dryrun",
    "  match:",
    "    namespaces: [kube-system]",
  );

  expect(coverageOf(text)).toEqual([]);
});

test("ignores a deny rule that excludes the exempt namespace", () => {
  const text = constraint(
    "  enforcementAction: deny",
    "  match:",
    "    namespaces: [kube-system]",
    "    excludedNamespaces: [kube-system]",
  );

  expect(coverageOf(text)).toEqual([]);
});

test("ignores a document that is not a Gatekeeper constraint", () => {
  const text = [
    "apiVersion: templates.gatekeeper.sh/v1",
    "kind: ConstraintTemplate",
    "metadata: { name: fixture-template }",
    "spec: {}",
  ].join("\n");

  expect(coverageOf(text)).toEqual([]);
});

test("refuses a file that is not valid YAML, and names the file", () => {
  expect(() => denyRules(file, "spec: [")).toThrow(file);
});

test("the failure names the rule, its file and the exempt namespace it covers", () => {
  const text = constraint("  enforcementAction: deny");
  const message = denyCoverageErrors(
    coverageOf(text, ["kube-system"]),
    valuesFile,
  ).join("\n");

  expect(message).toContain(rule);
  expect(message).toContain(file);
  expect(message).toContain("kube-system");
  expect(message).toContain(valuesFile);
});
