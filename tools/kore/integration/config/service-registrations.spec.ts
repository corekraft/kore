import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  loadServiceRegistrations,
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

const undercurrentSpec = {
  organization: "canary",
  environments: ["local"],
  gateway: "internal",
  components: { frontend: {}, bff: {} },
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
  return JSON.parse(await readFile(join(root, file), "utf8")) as Registration;
}

const organizationLabel = /^[a-z0-9]([a-z0-9]|-[a-z0-9])*$/;

async function declaredIn(
  root: string,
  environment: unknown,
  organization: string,
): Promise<boolean> {
  if (typeof environment !== "string") {
    return false;
  }
  try {
    await access(
      join(
        root,
        "infra/environments",
        environment,
        "organizations",
        `${organization}.json`,
      ),
    );
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function organizationError(
  root: string,
  file: string,
  service: Registration,
): Promise<string | undefined> {
  const spec = (service["spec"] ?? {}) as {
    organization?: unknown;
    environments?: unknown;
  };
  const environments: unknown[] = Array.isArray(spec.environments)
    ? spec.environments
    : [];
  if (spec.organization === undefined) {
    return `${file}: spec.organization is required: name platform, or a suborg declared for every environment in spec.environments`;
  }
  if (spec.organization === "platform") {
    return undefined;
  }
  const organization = spec.organization;
  if (
    typeof organization === "string" &&
    organizationLabel.test(organization) &&
    environments.length > 0
  ) {
    let declared = true;
    for (const environment of environments) {
      declared &&= await declaredIn(root, environment, organization);
    }
    if (declared) {
      return undefined;
    }
  }
  return `${file}: spec.organization ${JSON.stringify(organization)} is neither platform nor a suborg declared for every environment in spec.environments: set spec.organization to platform, or add infra/environments/<environment>/organizations/<name>.json for every environment in spec.environments`;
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

async function applicationSet(name: string, organization: string) {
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
  for (const { file, service } of all) {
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
    assert.equal(await organizationError(root, file, service), undefined);
    assert.ok(spec.environments.length > 0);
  }
});

test("the undercurrent record is the canary tenant's Service in local, with its two components and its internal gateway", async () => {
  const root = await findRoot();
  const record = await readRecord(root, undercurrentFile);
  assert.deepEqual(record, undercurrent);
  assert.equal(
    await organizationError(root, undercurrentFile, record),
    undefined,
  );
});

test("the Service record validation accepts the undercurrent record with its compare-options annotation, so the registration is loaded", async () => {
  const root = await findRoot();
  const names = await loadServiceRegistrations(root, "local");
  assert.ok(names.includes("undercurrent"), names.join(", "));
});

test("the organization check refuses a copy of the undercurrent record without spec.organization, and the error names spec.organization", async () => {
  const root = await findRoot();
  const copy = {
    ...undercurrent,
    spec: Object.fromEntries(
      Object.entries(undercurrentSpec).filter(
        ([key]) => key !== "organization",
      ),
    ),
  };
  assert.equal(
    await organizationError(
      root,
      `${serviceDirectory}/undercurrent-copy.yaml`,
      copy,
    ),
    `${serviceDirectory}/undercurrent-copy.yaml: spec.organization is required: name platform, or a suborg declared for every environment in spec.environments`,
  );
});

test("the organization check refuses an organization that is neither platform nor a suborg declared for every environment of the Service", async () => {
  const root = await findRoot();
  const refusal = (organization: string, environments: string[]) =>
    organizationError(root, undercurrentFile, {
      spec: { organization, environments },
    });
  const message = (organization: string) =>
    `${undercurrentFile}: spec.organization ${JSON.stringify(organization)} is neither platform nor a suborg declared for every environment in spec.environments: set spec.organization to platform, or add infra/environments/<environment>/organizations/<name>.json for every environment in spec.environments`;
  assert.equal(await refusal("acme", ["local"]), message("acme"));
  assert.equal(
    await refusal("canary", ["local", "staging"]),
    message("canary"),
  );
  assert.equal(await refusal("../platform", ["local"]), message("../platform"));
});

test("the golden-path delivery renders the undercurrent host as undercurrent.canary.kore.internal, from the record's name and organization", async () => {
  const record = await readRecord(await findRoot(), undercurrentFile);
  const set = await applicationSet(
    (record["metadata"] as { name: string }).name,
    (record["spec"] as { organization: string }).organization,
  );
  assert.match(
    set,
    /- name: ingress\.host\n\s+value: 'undercurrent\.canary\.kore\.internal'/,
  );
});

test("the golden-path delivery renders the undercurrent destination namespace as undercurrent--local, from the record's name", async () => {
  const record = await readRecord(await findRoot(), undercurrentFile);
  const set = await applicationSet(
    (record["metadata"] as { name: string }).name,
    (record["spec"] as { organization: string }).organization,
  );
  assert.match(set, /^\s+namespace: 'undercurrent--local'$/m);
});

test("loading the repository carries exactly the Service names the registration files declare, sorted", async () => {
  const declared = (await registrations())
    .map(({ service }) => (service["metadata"] as { name: string }).name)
    .sort();
  const repository = await loadRepository("local");
  assert.deepEqual([...(repository.registeredServices ?? [])], declared);
});
