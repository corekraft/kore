import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, test } from "vitest";
import {
  checkCrossFileRules,
  findRoot,
  loadRepository,
  loadServiceRegistrations,
  parseRecord,
} from "../../src/config/index.js";
import { localPlatform } from "../local-platform-support.js";

const run = promisify(execFile);
const platform = await localPlatform();

const serviceDirectory = "infra/services";
const undercurrentFile = `${serviceDirectory}/undercurrent.yaml`;
const revision = "c".repeat(40);
const signer =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.0.0";
const templateImages = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer,
  },
});

type Registration = Record<string, unknown>;

const isRegistration = (value: unknown): value is Registration =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function stringAt(container: unknown, key: string): string {
  assert.ok(isRegistration(container), `${key} is read from a JSON object`);
  const value = container[key];
  assert.ok(typeof value === "string", `${key} is a string`);
  return value;
}

const undercurrentSpec = {
  organization: "canary",
  domain: "undercurrent",
  repository: "github.com/corekraft/undercurrent",
  environments: ["local", "nonprod", "prod"],
  gateway: "internal",
  components: { frontend: {}, bff: {} },
  databases: [
    {
      name: "undercurrent-db",
      version: 18,
      size: "1Gi",
      retentionPolicy: "Retain",
      backup: true,
    },
  ],
  migration: {
    command: [
      "java",
      "-cp",
      "/app/app.jar:/app/libs/*",
      "dev.kore.bff.migration.MigrateKt",
    ],
  },
};

const undercurrent = {
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: {
    name: "undercurrent",
    annotations: { "argocd.argoproj.io/compare-options": "IgnoreExtraneous" },
  },
  spec: undercurrentSpec,
};

async function readRecord(root: string, file: string): Promise<Registration> {
  const parsed = await parseRecord(
    file,
    await readFile(join(root, file), "utf8"),
  );
  assert.ok(isRegistration(parsed), `${file} is a Service record object`);
  return parsed;
}

async function registrations(): Promise<
  { file: string; service: Registration }[]
> {
  const root = await findRoot();
  const names = (await readdir(join(root, serviceDirectory))).filter((f) =>
    f.endsWith(".yaml"),
  );
  return await Promise.all(
    names.map(async (name) => {
      const file = `${serviceDirectory}/${name}`;
      return { file, service: await readRecord(root, file) };
    }),
  );
}

async function applicationSet(
  name: string,
  organization: string,
  recordOrganizationHost = true,
) {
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
    `templateImages=${templateImages}`,
    "--set",
    `ingress.platformDomain=${platform.domain}`,
    "--set",
    "ingress.platformOrganization=platform",
    "--set",
    `ingress.recordOrganizationHost=${recordOrganizationHost}`,
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "undercurrentDelivery=true",
  ]);
  const docs = stdout
    .split("\n---\n")
    .filter((doc) => /^kind: ApplicationSet$/m.test(doc));
  assert.equal(docs.length, 1);
  return docs[0]!
    .replaceAll("{{ .metadata.name }}", name)
    .replaceAll("{{ .spec.organization }}", organization);
}

test("every Service registration is an XRD-admitted Service in an organization it may name", async () => {
  const all = await registrations();
  assert.ok(all.length > 0, "at least one registration exists");
  const root = await findRoot();
  const { environment } = await loadRepository("local");
  const { errors } = await checkCrossFileRules({ root, environment });
  assert.deepEqual(errors, []);
  for (const { service } of all) {
    const metadata = service["metadata"] as { name: string };
    const spec = service["spec"] as {
      environments: string[];
    };
    assert.equal(service["apiVersion"], "platform.kore.dev/v1alpha1");
    assert.equal(service["kind"], "Service");
    assert.match(metadata.name, /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/);
    assert.match(metadata.name, /^[a-z]/, "the name starts with a letter");
    assert.ok(
      metadata.name.length <= 51,
      "the name is at most 51 characters, so the Argo Application golden-path-<service> label fits 63",
    );
    assert.ok(!metadata.name.includes("--"));
    assert.ok(!/^(kube|kore)-/.test(metadata.name));
    assert.ok(spec.environments.length > 0);
  }
});

test("the undercurrent record is the canary tenant's Service in local, nonprod and prod, with its two components and its internal gateway", async () => {
  const root = await findRoot();
  const record = await readRecord(root, undercurrentFile);
  assert.deepEqual(record, undercurrent);
});

test("the nonprod and prod canary organizations are the local canary organization, so the record's organization resolves in every environment it names", async () => {
  const root = await findRoot();
  const local = await readFile(
    join(root, "infra/environments/local/organizations/canary.json"),
    "utf8",
  );
  for (const name of ["nonprod", "prod"]) {
    const declared = await readFile(
      join(root, `infra/environments/${name}/organizations/canary.json`),
      "utf8",
    );
    assert.equal(declared, local, name);
  }
});

const organizationRefusalPrefix = `${undercurrentFile}: spec.organization "canary"`;

const temporaryRoots: string[] = [];

afterAll(async () => {
  await Promise.all(
    temporaryRoots.map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function temporaryRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "kore-undercurrent-nonprod-"));
  temporaryRoots.push(root);
  await cp(join(await findRoot(), "infra"), join(root, "infra"), {
    recursive: true,
  });
  return root;
}

async function organizationErrorsForNonprodRecord(
  root: string,
  canaryInNonprod: boolean,
): Promise<string[]> {
  const record = {
    ...undercurrent,
    spec: { ...undercurrentSpec, environments: ["local", "nonprod"] },
  };
  await writeFile(join(root, undercurrentFile), JSON.stringify(record));
  const canary = join(
    root,
    "infra/environments/nonprod/organizations/canary.json",
  );
  if (canaryInNonprod) {
    await mkdir(dirname(canary), { recursive: true });
    await cp(
      join(
        await findRoot(),
        "infra/environments/local/organizations/canary.json",
      ),
      canary,
    );
  } else {
    await rm(canary, { force: true });
  }
  const { environment } = await loadRepository("nonprod");
  const { errors } = await checkCrossFileRules({ root, environment });
  return errors.filter((error) => error.startsWith(undercurrentFile));
}

test("refuses an undercurrent record that names nonprod while nonprod declares no canary organization, and names the record in the error", async () => {
  const root = await temporaryRepository();
  const refusals = await organizationErrorsForNonprodRecord(root, false);
  assert.equal(refusals.length, 1, refusals.join("\n"));
  assert.ok(
    refusals[0]?.startsWith(organizationRefusalPrefix),
    refusals.join("\n"),
  );
});

test("accepts an undercurrent record that names nonprod once nonprod declares the canary organization", async () => {
  const root = await temporaryRepository();
  const refusals = await organizationErrorsForNonprodRecord(root, true);
  assert.deepEqual(refusals, []);
});

test("the Service record validation accepts the undercurrent record with its compare-options annotation, so the registration is loaded", async () => {
  const root = await findRoot();
  const names = await loadServiceRegistrations(root, "local");
  assert.ok(names.includes("undercurrent"), names.join(", "));
});

test("the golden-path delivery renders the undercurrent host as undercurrent.canary.kore.internal, from the record's name and organization", async () => {
  const record = await readRecord(await findRoot(), undercurrentFile);
  const set = await applicationSet(
    stringAt(record["metadata"], "name"),
    stringAt(record["spec"], "organization"),
  );
  assert.match(
    set,
    /- name: ingress\.host\n\s+value: 'undercurrent\.canary\.kore\.internal'/,
  );
});

test("with the record-organization-host flag off, the golden-path delivery renders every host from the platform organization, not from the record", async () => {
  const record = await readRecord(await findRoot(), undercurrentFile);
  const set = await applicationSet(
    stringAt(record["metadata"], "name"),
    stringAt(record["spec"], "organization"),
    false,
  );
  assert.match(
    set,
    /- name: ingress\.host\n\s+value: 'undercurrent\.platform\.kore\.internal'/,
  );
  assert.doesNotMatch(set, /\{\{ \.spec\.organization \}\}/);
});

test("the golden-path delivery renders the undercurrent destination namespace as undercurrent--local, from the record's name", async () => {
  const record = await readRecord(await findRoot(), undercurrentFile);
  const set = await applicationSet(
    stringAt(record["metadata"], "name"),
    stringAt(record["spec"], "organization"),
  );
  assert.match(set, /^\s+namespace: 'undercurrent--local'$/m);
});

test("loading the repository carries exactly the Service names the registration files and the local records folder declare, sorted", async () => {
  const declared = (await registrations())
    .map(({ service }) => stringAt(service["metadata"], "name"))
    .concat("lanes")
    .sort();
  const repository = await loadRepository("local");
  assert.deepEqual(
    (repository.serviceRecords ?? []).map(({ name }) => name),
    declared,
  );
});
