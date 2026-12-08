import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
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

async function render(extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${revision}`,
    "--set-json",
    `templateImages=${lockEntries}`,
    ...extra,
  ]);
  return stdout;
}

const documents = (stdout: string) =>
  stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

const applicationSet = (stdout: string) =>
  documents(stdout).find((doc) => /^kind: ApplicationSet$/m.test(doc))!;

const records = (stdout: string) =>
  documents(stdout).find(
    (doc) =>
      /^kind: Application$/m.test(doc) &&
      /^  name: service-records$/m.test(doc),
  );

const tenancy = ["--set", "suborgTenancy=true", "--set", "serviceRecords=true"];

test("with suborgTenancy off the delivery render is byte-identical to the render without the value, so the flag-off chart is unchanged", async () => {
  assert.equal(
    await render(["--set", "suborgTenancy=false"]),
    await render([]),
  );
  assert.equal(
    await render([
      "--set",
      "suborgTenancy=false",
      "--set",
      "serviceRecords=true",
    ]),
    await render(["--set", "serviceRecords=true"]),
  );
});

test("with suborgTenancy on the ApplicationSet takes each service's spec file from one git files generator that excludes release files, with no merge generator", async () => {
  const set = applicationSet(await render(tenancy));
  assert.doesNotMatch(set, /merge:/);
  assert.doesNotMatch(set, /mergeKeys/);
  assert.match(
    set,
    /- git:\n\s+repoURL: "https:\/\/github\.com\/corekraft\/kore\.git"\n\s+revision: "c+"\n\s+files:\n\s+- path: "infra\/environments\/local\/services\/\*\.json"\n\s+- path: "infra\/environments\/local\/services\/\*\.release\.json"\n\s+exclude: true/,
  );
});

test("with suborgTenancy on and app-delivery off the workload's valueFiles carry its release file, ignored when missing, and no flags file", async () => {
  const set = applicationSet(await render(tenancy));
  assert.match(
    set,
    /ignoreMissingValueFiles: true\n\s+valueFiles:\n\s+- "(\.\.\/)+infra\/environments\/local\/services\/\{\{ \.metadata\.name \}\}\.release\.json"\n\s+destination:/,
  );
  assert.doesNotMatch(set, /flags\//);
});

test("with suborgTenancy and app-delivery on the workload's valueFiles carry its release file and its flags file", async () => {
  const set = applicationSet(
    await render([...tenancy, "--set", "appDelivery=true"]),
  );
  assert.match(
    set,
    /valueFiles:\n\s+- "(\.\.\/)+infra\/environments\/local\/services\/\{\{ \.metadata\.name \}\}\.release\.json"\n\s+- "(\.\.\/)+infra\/environments\/local\/flags\/\{\{ \.metadata\.name \}\}\.json"/,
  );
});

test("with suborgTenancy on the workload deploys into the namespace of its record's suborg and uses that suborg's Argo CD project", async () => {
  const set = applicationSet(await render(tenancy));
  assert.match(set, /project: '\{\{ \.spec\.organization \}\}'/);
  assert.match(set, /namespace: '\{\{ \.spec\.organization \}\}'/);
  assert.doesNotMatch(set, /--local'/);
});

test("with suborgTenancy on the ApplicationSet creates no namespace, because the Organization composition owns the suborg namespace and its labels", async () => {
  const set = applicationSet(
    await render([
      ...tenancy,
      "--set",
      "sharedGateway=true",
      "--set",
      "templateAdmission=true",
    ]),
  );
  assert.doesNotMatch(set, /CreateNamespace=/);
  assert.doesNotMatch(set, /syncOptions/);
  assert.doesNotMatch(set, /managedNamespaceMetadata/);
});

test("with suborgTenancy on the records Application syncs the environment's services directory, applies only spec files and never a release file, without prune", async () => {
  const app = records(await render(tenancy));
  assert.ok(app, "the records Application is rendered");
  assert.match(app, /path: "infra\/environments\/local\/services"/);
  assert.match(app, /include: "\*\.json"\n\s+exclude: "\*\.release\.json"/);
  assert.doesNotMatch(app, /infra\/services/);
  assert.match(app, /prune: false/);
});

test("with suborgTenancy on the records and the workload read only their own environment's records, so vps never reads the local overlay", async () => {
  const stdout = await render([...tenancy, "--set", "environment=vps"]);
  assert.match(records(stdout)!, /path: "infra\/environments\/vps\/services"/);
  assert.match(
    applicationSet(stdout),
    /infra\/environments\/vps\/services\/\*\.json/,
  );
  assert.doesNotMatch(stdout, /infra\/environments\/local\/services/);
});

test("with suborgTenancy on and app-delivery off the image parameters are the image lock's digests, so no record's digest overrides the lock", async () => {
  const set = applicationSet(await render(tenancy));
  assert.match(
    set,
    new RegExp(
      `name: frontend\\.image\\n\\s+value: "ghcr\\.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}"`,
    ),
  );
  assert.match(
    set,
    new RegExp(
      `name: bff\\.image\\n\\s+value: "ghcr\\.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}"`,
    ),
  );
  assert.doesNotMatch(set, /dig "spec"|attestation|"commit"/);
});

test("with suborgTenancy on the workload prunes a deleted record and the records Application keeps every object it applied", async () => {
  const stdout = await render(tenancy);
  assert.match(applicationSet(stdout), /automated:\n\s+prune: true/);
  assert.match(records(stdout)!, /automated:\n\s+prune: false/);
});

test("with suborgTenancy on and serviceRecords off the render refuses, naming the records it needs, because the suborg namespaces are applied by the Service composition", async () => {
  await expect(render(["--set", "suborgTenancy=true"])).rejects.toThrow(
    /suborgTenancy needs serviceRecords/,
  );
});
