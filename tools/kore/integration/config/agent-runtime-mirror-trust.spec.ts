import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const issuer = "https://token.actions.githubusercontent.com";
const mirror = "ghcr.io/corekraft/kore/mirror";
const original = "ghcr.io/corekraft/agent-runtime/service";
const serviceRepository = `${mirror}/agent-runtime-service`;
const serviceDigest =
  "sha256:c75bf0a10c6323cdad64bb69d8aeb4d6bff0e38dfbf92a7e10400adc1ef37db3";
const serviceReference = `${serviceRepository}@${serviceDigest}`;
const signer =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@47edb19a16c1ffd4be0596585c826df5bdc8f787";
const appSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456789abcdef0123456789abcdef01234567";

const trust = {
  type: "keyless",
  mode: "warn",
  issuer,
  subjects: [
    "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0",
  ],
  appSubjects: [appSubject],
  agentRuntimeMirrorSubjects: [signer],
};

interface Identity {
  issuer: string;
  subject?: string;
  subjectRegExp?: string;
  issuerRegExp?: string;
}

interface Authority {
  name: string;
  keyless?: { identities: Identity[] };
  key?: unknown;
  static?: unknown;
  ctlog?: unknown;
  source?: { oci?: string; signaturePullSecrets?: unknown }[];
}

interface Policy {
  metadata: { name: string };
  spec: {
    mode: string;
    images: { glob: string }[];
    authorities: Authority[];
  };
}

async function policies(
  values: Record<string, unknown>,
  flagOn = true,
): Promise<Policy[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-image-policy",
    join(root, "infra/charts/image-policy"),
    "--set-string",
    "platform.registry.address=registry.example:5000",
    "--set-string",
    `platform.mirror.repository=${mirror}`,
    "--set",
    `features.agent-runtime-service=${flagOn}`,
    "--set-json",
    `trust=${JSON.stringify(values)}`,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Policy | null)
    .filter((policy): policy is Policy => policy !== null);
}

function named(all: Policy[], name: string): Policy {
  const found = all.find((policy) => policy.metadata.name === name);
  assert.ok(found, `the chart renders ${name}`);
  return found;
}

function identitiesOf(policy: Policy): Identity[] {
  return policy.spec.authorities.flatMap(
    (authority) => authority.keyless?.identities ?? [],
  );
}

function globMatches(glob: string, reference: string): boolean {
  const pattern = glob
    .replaceAll(".", "\\.")
    .replaceAll("**", "#")
    .replaceAll("*", "[^/]*")
    .replaceAll("#", ".*");
  return new RegExp(`^${pattern}$`).test(reference);
}

function admits(identities: Identity[], subject: string): boolean {
  return identities.some(
    (allowed) => allowed.issuer === issuer && allowed.subject === subject,
  );
}

const mirrorPolicy = "kore-app-agent-runtime-mirror";

test("the mirrored service name matches the new rule, which names the listed signer and reads the original repository", async () => {
  const policy = named(await policies(trust), mirrorPolicy);
  assert.equal(
    globMatches(policy.spec.images[0]!.glob, serviceReference),
    true,
  );
  assert.deepEqual(identitiesOf(policy), [{ issuer, subject: signer }]);
  assert.equal(policy.spec.authorities[0]!.source?.[0]?.oci, original);
});

test("no authority of the mirror rule admits without a signature: it is enforce, and every authority is keyless", async () => {
  const policy = named(await policies(trust), mirrorPolicy);
  assert.equal(policy.spec.mode, "enforce");
  for (const authority of policy.spec.authorities) {
    assert.ok(authority.keyless, `${authority.name} is keyless`);
    assert.equal(authority.key, undefined, `${authority.name} holds no key`);
    assert.equal(
      authority.static,
      undefined,
      `${authority.name} is not static`,
    );
  }
});

test("the mirror rule names that signer and no other, with no wildcard in its identity", async () => {
  const policy = named(await policies(trust), mirrorPolicy);
  const identities = identitiesOf(policy);
  assert.deepEqual(identities, [{ issuer, subject: signer }]);
  for (const identity of identities) {
    assert.deepEqual(Object.keys(identity).sort(), ["issuer", "subject"]);
  }
});

test("source.oci is present and names the original repository of the service", async () => {
  const policy = named(await policies(trust), mirrorPolicy);
  const sources = policy.spec.authorities[0]!.source;
  assert.ok(sources?.[0]?.oci, "the mirror rule has a source.oci");
  assert.equal(sources[0]!.oci, original);
});

test("the mirror rule matches the digest and the tag of the service repository and no sibling repository", async () => {
  const policy = named(await policies(trust), mirrorPolicy);
  const globs = policy.spec.images.map(({ glob }) => glob);
  assert.ok(globs.some((glob) => globMatches(glob, serviceReference)));
  assert.ok(
    globs.some((glob) => globMatches(glob, `${serviceRepository}:0.1.0`)),
  );
  for (const glob of globs) {
    assert.equal(
      globMatches(glob, `${serviceRepository}-canary@${serviceDigest}`),
      false,
    );
    assert.equal(
      globMatches(
        glob,
        `${mirror}/agent-runtime-agent-sandbox@${serviceDigest}`,
      ),
      false,
    );
  }
});

test("the mirror rule refuses each other signer of the service image", async () => {
  const identities = identitiesOf(named(await policies(trust), mirrorPolicy));
  assert.equal(admits(identities, signer), true, "the positive control");
  const otherSigners: Record<string, string> = {
    "the release workflow of the tag v0.86.0":
      "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.86.0",
    "an earlier app image build": appSubject,
    "a branch build of the app image workflow":
      "https://github.com/corekraft/kore/.github/workflows/app-images.yml@refs/heads/main",
    "an app image workflow of another repository":
      "https://github.com/someone-else/kore/.github/workflows/app-images.yml@47edb19a16c1ffd4be0596585c826df5bdc8f787",
    "another workflow file on the same commit":
      "https://github.com/corekraft/kore/.github/workflows/build.yaml@47edb19a16c1ffd4be0596585c826df5bdc8f787",
  };
  for (const [form, subject] of Object.entries(otherSigners)) {
    assert.equal(admits(identities, subject), false, `refuses ${form}`);
  }
});

test("an image of the service repository with another signer is matched by the enforce rule, and the warn rule matches it beside", async () => {
  const all = await policies(trust);
  const enforce = named(all, mirrorPolicy);
  const warn = named(all, "kore-platform-images");
  assert.equal(
    globMatches(enforce.spec.images[0]!.glob, serviceReference),
    true,
  );
  assert.equal(
    warn.spec.images.some(({ glob }) => globMatches(glob, serviceReference)),
    true,
    "both rules match, so the enforce rule decides",
  );
  assert.equal(warn.spec.mode, "warn");
  assert.equal(
    admits(
      identitiesOf(enforce),
      "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.86.0",
    ),
    false,
  );
});

test("the wide warn rule renders the same with the flag on as with the flag off", async () => {
  const on = named(await policies(trust, true), "kore-platform-images");
  const off = named(await policies(trust, false), "kore-platform-images");
  expect(on).toEqual(off);
});

test("the mirror rule is not added to the app rule of the service, and the app rule keeps its identities", async () => {
  const app = named(await policies(trust), "kore-app-agent-runtime");
  assert.deepEqual(
    app.spec.images.map(({ glob }) => glob),
    ["ghcr.io/corekraft/agent-runtime/**"],
  );
  assert.deepEqual(
    identitiesOf(app).map(({ subject }) => subject),
    [appSubject],
  );
  assert.equal(
    globMatches("ghcr.io/corekraft/agent-runtime/**", serviceReference),
    false,
  );
});

test("the chart renders no sandbox mirror rule", async () => {
  const names = (await policies(trust)).map((policy) => policy.metadata.name);
  assert.equal(
    names.some((name) => name.includes("sandbox")),
    false,
  );
});

test("with the flag agent-runtime-service off, no mirror rule renders", async () => {
  const names = (await policies(trust, false)).map(
    (policy) => policy.metadata.name,
  );
  assert.equal(names.includes(mirrorPolicy), false);
});

test("the render fails and names trust.agentRuntimeMirrorSubjects when that list is empty", async () => {
  await assert.rejects(
    policies({ ...trust, agentRuntimeMirrorSubjects: [] }),
    /trust\.agentRuntimeMirrorSubjects/,
  );
});

test("each nonprod mirror signer is one of the app image workflow subjects", async () => {
  const repository = await loadRepository("nonprod");
  const values = repository.imageTrustValues?.["trust"] as {
    agentRuntimeMirrorSubjects: string[];
    appSubjects: string[];
  };
  assert.ok(
    values.agentRuntimeMirrorSubjects.length > 0,
    "trust.agentRuntimeMirrorSubjects lists at least one signer",
  );
  for (const subject of values.agentRuntimeMirrorSubjects) {
    assert.ok(
      values.appSubjects.includes(subject),
      `${subject} is listed in trust.appSubjects`,
    );
  }
});

test("refuses a placeholder signer of forty zeros in the nonprod trust lists, which the merge commit replaces", async () => {
  const repository = await loadRepository("nonprod");
  const values = repository.imageTrustValues?.["trust"] as {
    agentRuntimeMirrorSubjects: string[];
    appSubjects: string[];
  };
  for (const subject of [
    ...values.agentRuntimeMirrorSubjects,
    ...values.appSubjects,
  ]) {
    assert.doesNotMatch(subject, /@0{40}$/, `${subject} is a placeholder`);
  }
});
