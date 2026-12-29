import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const revision = "c".repeat(40);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});

async function delivery(...extra: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${revision}`,
    "--set",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    ...extra,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const applications = (docs: string[]) =>
  docs.filter((doc) => /^kind: Application$/m.test(doc));

const applicationSet = (docs: string[]) =>
  docs.find((doc) => /^kind: ApplicationSet$/m.test(doc))!;

test("with serviceRecords off the render adds no records Application, and the ApplicationSet keeps CreateNamespace so the sync creates the app namespace", async () => {
  const docs = await delivery();
  assert.equal(applications(docs).length, 0);
  assert.match(applicationSet(docs), /- CreateNamespace=true/);
});

test("with serviceRecords on the render adds one Application that syncs the Service records from git at the reviewed commit, without prune", async () => {
  const apps = applications(await delivery("--set", "serviceRecords=true"));
  assert.equal(apps.length, 1);
  const app = apps[0]!;
  assert.match(
    app,
    /^metadata:\n  name: service-records\n  namespace: argocd$/m,
  );
  assert.match(app, /project: "default"/);
  assert.match(app, /repoURL: "https:\/\/github.com\/corekraft\/kore.git"/);
  assert.match(app, new RegExp(`targetRevision: "${revision}"`));
  assert.match(app, /path: "infra\/services"/);
  assert.match(app, /include: "\*\.yaml"/);
  assert.match(app, /server: https:\/\/kubernetes\.default\.svc/);
  assert.match(app, /prune: false/);
  assert.match(app, /selfHeal: true/);
});

test("with serviceRecords on the ApplicationSet sets no CreateNamespace, because the Service composition is the one owner of the app namespace", async () => {
  const set = applicationSet(await delivery("--set", "serviceRecords=true"));
  assert.ok(set, "the ApplicationSet is still rendered");
  assert.doesNotMatch(set, /CreateNamespace=/);
  assert.doesNotMatch(set, /syncOptions/);
  assert.match(set, /prune: true/);
});

test("with undercurrentDelivery and flagServiceDelivery off the ApplicationSet selects every record except undercurrent and flag-service, so the golden-path-example delivery still renders and both Service records are held", async () => {
  const set = applicationSet(await delivery());
  assert.match(
    set,
    /selector: \{matchExpressions: \[\{key: metadata\.name, operator: NotIn, values: \[undercurrent, flag-service\]\}\]\}/,
  );
});

test("with undercurrentDelivery and flagServiceDelivery off the records Application excludes both record files, so each Service record is held in both places", async () => {
  const apps = applications(await delivery("--set", "serviceRecords=true"));
  assert.equal(apps.length, 1);
  assert.match(
    apps[0]!,
    /include: "\*\.yaml"\n\s+exclude: "\{undercurrent\.yaml,flag-service\.yaml\}"/,
  );
});

test("with undercurrentDelivery on neither the ApplicationSet nor the records Application filters out the undercurrent record", async () => {
  const docs = await delivery(
    "--set",
    "serviceRecords=true",
    "--set",
    "undercurrentDelivery=true",
  );
  assert.doesNotMatch(applicationSet(docs), /values: \[[^\]]*undercurrent/);
  const apps = applications(docs);
  assert.equal(apps.length, 1);
  assert.doesNotMatch(apps[0]!, /undercurrent\.yaml/);
});

test("with flagServiceDelivery off the records Application holds the flag service record file while undercurrentDelivery is on", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "undercurrentDelivery=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(
    apps[0]!,
    /include: "\*\.yaml"\n\s+exclude: "flag-service\.yaml"/,
  );
});

test("with flagServiceDelivery on neither the ApplicationSet nor the records Application filters out the flag service record", async () => {
  const docs = await delivery(
    "--set",
    "serviceRecords=true",
    "--set",
    "undercurrentDelivery=true",
    "--set",
    "flagServiceDelivery=true",
  );
  assert.doesNotMatch(applicationSet(docs), /values: \[[^\]]*flag-service/);
  const apps = applications(docs);
  assert.equal(apps.length, 1);
  assert.doesNotMatch(apps[0]!, /flag-service\.yaml/);
});

test("with suborgTenancy and undercurrentDelivery and flagServiceDelivery off the records Application excludes the undercurrent and flag service record files, so both Service records are held in git's suborg layout too", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "suborgTenancy=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(
    apps[0]!,
    /exclude: "\{\*\.release\.json,undercurrent\.json,flag-service\.json\}"/,
  );
});

test("with suborgTenancy and undercurrentDelivery on and flagServiceDelivery off the records Application excludes the flag service record file, and keeps undercurrent", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "suborgTenancy=true",
      "--set",
      "undercurrentDelivery=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(apps[0]!, /exclude: "\{\*\.release\.json,flag-service\.json\}"/);
});

test("with suborgTenancy and flagServiceDelivery on and undercurrentDelivery off the records Application excludes the undercurrent record file, and keeps the flag service record", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "suborgTenancy=true",
      "--set",
      "flagServiceDelivery=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(apps[0]!, /exclude: "\{\*\.release\.json,undercurrent\.json\}"/);
});

test("with flagServiceDelivery on and undercurrentDelivery off the ApplicationSet selects every record except undercurrent, so the flag service record is not held back", async () => {
  const set = applicationSet(
    await delivery("--set", "flagServiceDelivery=true"),
  );
  assert.match(
    set,
    /selector: \{matchExpressions: \[\{key: metadata\.name, operator: NotIn, values: \[undercurrent\]\}\]\}/,
  );
});

test("with flagServiceDelivery on and undercurrentDelivery off the records Application excludes only the undercurrent record file", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "flagServiceDelivery=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(apps[0]!, /include: "\*\.yaml"\n\s+exclude: "undercurrent\.yaml"/);
});

test("with suborgTenancy and undercurrentDelivery on the records Application keeps the undercurrent record file", async () => {
  const apps = applications(
    await delivery(
      "--set",
      "serviceRecords=true",
      "--set",
      "suborgTenancy=true",
      "--set",
      "undercurrentDelivery=true",
      "--set",
      "flagServiceDelivery=true",
    ),
  );
  assert.equal(apps.length, 1);
  assert.match(apps[0]!, /exclude: "\*\.release\.json"/);
});
