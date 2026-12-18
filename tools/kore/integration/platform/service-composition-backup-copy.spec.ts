import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const chart = join(root, "infra/charts/platform-apis");

function render(...extra: string[]): string {
  return execFileSync(
    "helm",
    [
      "template",
      "kore-platform-apis",
      chart,
      "--set-string",
      "platformDomain=kore.internal",
      ...extra,
    ],
    { encoding: "utf8" },
  );
}

function extractComposition(rendered: string): string {
  const documents = rendered.split(/^---$/m);
  const found = documents.find((document) =>
    /^  name: service-local$/m.test(document),
  );
  assert.ok(found, "the chart renders the service-local Composition");
  return found;
}

test("with database-backups off, the Service composition renders no Role or RoleBinding for backup copy", () => {
  const rendered = render("--set", "features.database-backups=false");
  const composition = extractComposition(rendered);
  assert.doesNotMatch(
    composition,
    /kind: Role/,
    "the composition should not render any Role when database-backups is off",
  );
  assert.doesNotMatch(
    composition,
    /kind: RoleBinding/,
    "the composition should not render any RoleBinding when database-backups is off",
  );
});

test("with database-backups absent (default off), the Service composition renders no Role or RoleBinding", () => {
  const rendered = render();
  const composition = extractComposition(rendered);
  assert.doesNotMatch(
    composition,
    /kind: Role/,
    "the composition should not render any Role by default",
  );
  assert.doesNotMatch(
    composition,
    /kind: RoleBinding/,
    "the composition should not render any RoleBinding by default",
  );
});

test("with database-backups on, the Service composition renders a Role for backup copy with only get verb on the backup secret", () => {
  const rendered = render("--set", "features.database-backups=true");
  const composition = extractComposition(rendered);

  assert.ok(
    composition.includes("kind: Role"),
    "the composition should render a Role when database-backups is on",
  );

  assert.ok(
    composition.includes('- apiGroups: [""]'),
    "the Role rule should target the core API group",
  );
  assert.ok(
    composition.includes('resources: ["secrets"]'),
    "the Role rule should target secrets",
  );
  assert.ok(
    composition.includes('verbs: ["get"]'),
    "the Role rule should only grant the get verb",
  );

  assert.ok(
    composition.includes("resourceNames:"),
    "the Role rule should use resourceNames",
  );
});

test("with database-backups on, the Service composition renders a RoleBinding for backup copy", () => {
  const rendered = render("--set", "features.database-backups=true");
  const composition = extractComposition(rendered);

  assert.ok(
    composition.includes("kind: RoleBinding"),
    "the composition should render a RoleBinding when database-backups is on",
  );

  assert.ok(
    composition.includes('kind: ServiceAccount'),
    "the RoleBinding should reference a ServiceAccount",
  );
  assert.ok(
    composition.includes('name: kore-backup-copy'),
    "the RoleBinding should reference the kore-backup-copy service account",
  );
  assert.ok(
    composition.includes('namespace: kore-backup'),
    "the RoleBinding should reference the kore-backup namespace",
  );

  assert.ok(
    composition.includes('kind: Role'),
    "the RoleBinding should reference a Role",
  );
});

test("the Role and RoleBinding use composition-resource-name annotation", () => {
  const rendered = render("--set", "features.database-backups=true");
  const composition = extractComposition(rendered);

  assert.ok(
    composition.includes(
      "gotemplating.fn.crossplane.io/composition-resource-name",
    ),
    "the Role and RoleBinding should have the composition-resource-name annotation for Crossplane retries",
  );
});

test("the Service composition does not render list or watch verbs for the backup copy Role", () => {
  const rendered = render("--set", "features.database-backups=true");
  const composition = extractComposition(rendered);

  const roleStart = composition.indexOf("kind: Role");
  const nextResourceStart = composition.indexOf("---", roleStart);
  const roleSection = composition.substring(
    roleStart,
    nextResourceStart > roleStart ? nextResourceStart : composition.length,
  );

  assert.doesNotMatch(
    roleSection,
    /verbs:[\s\S]*?"list"/,
    "the Role should not grant the list verb",
  );
  assert.doesNotMatch(
    roleSection,
    /verbs:[\s\S]*?"watch"/,
    "the Role should not grant the watch verb",
  );
});
