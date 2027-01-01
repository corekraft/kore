import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  chart,
  keylessTrust,
  named,
  records,
  render,
  root,
} from "./image-policy-render-support.js";

const flagOffSnapshot = join(
  root,
  "tools/kore/src/platform/fixtures/image-policy.app-image-trust-off.yaml",
);

const checkout = {
  service: "checkout",
  repository: "github.com/example-org/checkout",
  digests: [`sha256:${"a".repeat(64)}`],
};

const predicateTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
];

const appSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456789abcdef0123456789abcdef01234567";

const withAppSubject = { ...keylessTrust, appSubjects: [appSubject] };

const flags = (on: boolean): string[] => [
  "--set",
  "features.suborg-image-policy=true",
  "--set",
  `features.app-image-trust=${on}`,
  ...records([checkout]),
];

const renderedPolicy = (
  on: boolean,
  name: string,
  trust: Record<string, unknown> = withAppSubject,
): string => {
  const policy = named(render(trust, ...flags(on)), name);
  assert.ok(policy, `${name} renders`);
  return policy;
};

const withoutComments = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");

const mainSnapshot = (): Promise<string> => readFile(flagOffSnapshot, "utf8");

test("with app-image-trust off, the rendered objects equal main's snapshot, comment lines aside", async () => {
  assert.equal(
    withoutComments(render(keylessTrust, ...flags(false))),
    await mainSnapshot(),
  );
});

test("with app-image-trust off, an entry in appSubjects changes nothing in the render", async () => {
  assert.equal(
    withoutComments(render(withAppSubject, ...flags(false))),
    await mainSnapshot(),
  );
});

test("app-delivery does not gate app image trust: on alone, the render equals main's snapshot", async () => {
  assert.equal(
    withoutComments(
      render(
        withAppSubject,
        ...flags(false),
        "--set",
        "features.app-delivery=true",
      ),
    ),
    await mainSnapshot(),
  );
});

test("with app-image-trust on, the signature policy trusts the release subjects and the app subjects", () => {
  const policy = renderedPolicy(true, "kore-app-checkout");
  for (const subject of [...keylessTrust.subjects, appSubject]) {
    assert.ok(policy.includes(`subject: "${subject}"`), subject);
  }
  assert.ok(
    policy.includes(
      `"subjects":${JSON.stringify([...keylessTrust.subjects, appSubject])}`,
    ),
  );
});

test("with app-image-trust on and no appSubjects, the signature policy equals the flag-off one", () => {
  assert.equal(
    renderedPolicy(true, "kore-app-checkout", keylessTrust),
    renderedPolicy(false, "kore-app-checkout", keylessTrust),
  );
});

test("with app-image-trust on, the signature policy stays in enforce mode with no attestations", () => {
  const policy = renderedPolicy(true, "kore-app-checkout");
  assert.match(policy, /^  mode: enforce$/m);
  assert.doesNotMatch(policy, /attestations:/);
  assert.doesNotMatch(policy, /predicateType:/);
  assert.doesNotMatch(policy, /urn:kore:/);
  assert.match(policy, /^    - name: platform-workflow$/m);
});

test("with app-image-trust on, a separate attestation policy requires all three attestations", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  for (const predicateType of predicateTypes) {
    assert.match(policy, new RegExp(`predicateType: "${predicateType}"`));
  }
  assert.equal(
    (policy.match(/predicateType: /g) ?? []).length,
    predicateTypes.length,
  );
});

test("with app-image-trust on, the attestation policy starts in warn mode, the audit mode of a new policy", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  assert.match(policy, /^  mode: warn$/m);
  assert.doesNotMatch(policy, /^  mode: enforce$/m);
});

test("with app-image-trust on, the attestation policy's authority takes both lists under its own name", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  for (const subject of [...keylessTrust.subjects, appSubject]) {
    assert.ok(policy.includes(`subject: "${subject}"`), subject);
  }
  assert.match(policy, /^    - name: platform-attestations$/m);
  assert.doesNotMatch(policy, /^    - name: platform-workflow$/m);
});

test("with app-image-trust on, the attestation policy's rule reads the attestations shape and binds them to the record's repository", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  assert.match(
    policy,
    /input\.authorityMatches\["platform-attestations"\]\.attestations/,
  );
  assert.match(policy, /"repository":"github\.com\/example-org\/checkout"/);
});

test("the platform and template image policies never list an app subject", () => {
  for (const on of [true, false]) {
    for (const name of ["kore-platform-images", "kore-template-images"]) {
      assert.doesNotMatch(renderedPolicy(on, name), /app-images\.yml/);
    }
  }
});

test("with app-image-trust off, no attestation policy renders", () => {
  assert.equal(
    named(
      render(withAppSubject, ...flags(false)),
      "kore-app-attestations-checkout",
    ),
    undefined,
  );
});

const committed = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(join(root, path), "utf8"));

const environments = ["local", "vps", "managed-example"];

test("the catalog declares app-image-trust for every environment, with no prerequisite", async () => {
  const { flags: entries } = (await committed("infra/catalog/flags.yaml")) as {
    flags: { name: string }[];
  };
  assert.deepEqual(
    entries.find((entry) => entry.name === "app-image-trust"),
    { name: "app-image-trust", kind: "feature", applies: environments },
  );
});

test("every overlay keeps app-image-trust off", async () => {
  for (const name of environments) {
    const environment = (await committed(
      `infra/environments/${name}/environment.yaml`,
    )) as { features: Record<string, boolean> };
    assert.equal(environment.features["app-image-trust"], false, name);
  }
});

const localOverlay = join(
  root,
  "infra/environments/local/values/image-policy.yaml",
);
const previousLocalAppSigner =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const localAppSigner =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@bb91b02986f1e1b532c8539f3e4c0ecd833b8a54";

const localValues = async (): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(localOverlay, "utf8"));

test("only the local overlay names an app signer, the one exact commit in appSigners", async () => {
  assert.deepEqual((await localValues()).appSigners, {
    trust: {
      type: "keyless",
      issuer: "https://token.actions.githubusercontent.com",
      subjects: [previousLocalAppSigner, localAppSigner],
    },
  });
  assert.doesNotMatch(await readFile(localOverlay, "utf8"), /appSubjects/);
  for (const name of ["vps", "managed-example"]) {
    const values = await readFile(
      join(root, `infra/environments/${name}/values/image-policy.yaml`),
      "utf8",
    );
    assert.doesNotMatch(values, /appSubjects|appSigners|app-images\.yml/, name);
  }
  for (const name of ["nonprod", "prod"]) {
    const values = await readFile(
      join(root, `infra/environments/${name}/values/image-policy.yaml`),
      "utf8",
    );
    assert.doesNotMatch(values, /appSigners/, name);
  }
});

const renderLocal = (file: string, on: boolean): string =>
  execFileSync(
    "helm",
    [
      "template",
      "kore-image-policy",
      chart,
      "-f",
      file,
      "--set-string",
      "platform.registry.address=registry.example:5000",
      "--set",
      `features.app-image-trust=${on}`,
      ...records([]),
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );

test.each([true, false])(
  "the admission render of local, with app-image-trust %s, is the same to the byte with and without appSigners",
  async (on) => {
    const withoutSigners = await localValues();
    delete withoutSigners.appSigners;
    const file = join(
      await mkdtemp(join(tmpdir(), "app-signer-render-")),
      "image-policy.json",
    );
    await writeFile(file, JSON.stringify(withoutSigners));
    const rendered = renderLocal(localOverlay, on);
    assert.match(rendered, /name: kore-platform-images/);
    assert.equal(rendered, renderLocal(file, on));
  },
);
