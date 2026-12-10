import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const v022 =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.22.0";
const v025 =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.25.0";
const v027 =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.27.0";

test("every overlay gives the template policy its own keyless trust, admitting v0.25.0 and v0.22.0 (local also v0.27.0, trusted there alone), in warn", async () => {
  for (const environment of ["local", "vps", "managed-example"]) {
    const admitted =
      environment === "local" ? [v027, v025, v022] : [v025, v022];
    const repository = await loadRepository(environment);
    const templates: unknown = repository.imageTrustValues?.["templates"];
    const trust: unknown = isRecord(templates) ? templates["trust"] : undefined;
    assert.ok(isRecord(trust), `${environment} declares templates.trust`);
    assert.equal(
      trust["type"],
      "keyless",
      `${environment} templates.trust is keyless`,
    );
    assert.equal(
      trust["issuer"],
      "https://token.actions.githubusercontent.com",
      `${environment} templates.trust uses the GitHub Actions issuer`,
    );
    assert.deepEqual(
      trust["subjects"],
      admitted,
      `${environment} templates.trust admits the release signers ${admitted.join(", ")}`,
    );
    assert.equal(
      trust["mode"],
      "warn",
      `${environment} templates.trust stays in warn`,
    );
  }
});

test("the platform policy of vps and managed-example no longer admits v0.22.0, which only the template policy needs; the platform stays in warn", async () => {
  for (const environment of ["vps", "managed-example"]) {
    const repository = await loadRepository(environment);
    const trust: unknown = repository.imageTrustValues?.["trust"];
    assert.ok(isRecord(trust), `${environment} declares a trust authority`);
    assert.ok(
      Array.isArray(trust["subjects"]) && !trust["subjects"].includes(v022),
      `${environment} platform trust no longer lists v0.22.0`,
    );
    assert.equal(trust["mode"], "warn", `${environment} stays in warn`);
  }
});

test("local keeps its key platform trust untouched", async () => {
  const repository = await loadRepository("local");
  assert.deepEqual(repository.imageTrustValues?.["trust"], {
    type: "key",
    mode: "enforce",
    signaturePullSecret: "kore-registry-read",
    keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
  });
});

const enrolmentLabel = "policy.sigstore.dev/include";

const enrolmentCounts: Record<string, number> = {
  "infra/charts/golden-path-delivery/templates/applicationset.yaml": 1,
  "infra/charts/platform-apis/templates/service-composition.yaml": 1,
  "infra/charts/platform-apis/templates/organization-composition.yaml": 2,
  "infra/charts/platform-apis/templates/platform-namespace.yaml": 1,
};

const organizationEnrolmentSteps = [
  "compose-suborg-namespace",
  "compose-suborg-preview",
];

const enrolmentStepsOf = (body: string): string[] =>
  body
    .split(/^    - step: /m)
    .slice(1)
    .filter((step) => step.includes(enrolmentLabel))
    .map((step) => step.slice(0, step.indexOf("\n")));

test("the only namespace enrolment in git is a namespace creator's label, each behind its own flag (ADR 0181, ADR 0165)", async () => {
  const root = await findRoot();
  const carriers: string[] = [];
  for (const dir of ["infra/charts", "infra/environments"]) {
    const files = (await readdir(join(root, dir), { recursive: true })).filter(
      (f) => /\.(ya?ml|tpl)$/.test(f),
    );
    for (const file of files) {
      const body = await readFile(join(root, dir, file), "utf8");
      if (body.includes(enrolmentLabel)) {
        carriers.push(`${dir}/${file}`);
      }
    }
  }
  assert.deepEqual(
    carriers.sort(),
    Object.keys(enrolmentCounts).sort(),
    "only the golden-path creators may carry the enrolment label",
  );
  for (const [file, count] of Object.entries(enrolmentCounts)) {
    const body = await readFile(join(root, file), "utf8");
    assert.equal(
      body.split(enrolmentLabel).length - 1,
      count,
      `${file} carries the enrolment label exactly ${count} time(s), one per creator step`,
    );
  }
  const organization = await readFile(
    join(
      root,
      "infra/charts/platform-apis/templates/organization-composition.yaml",
    ),
    "utf8",
  );
  assert.deepEqual(
    enrolmentStepsOf(organization),
    organizationEnrolmentSteps,
    "the Organization composition enrols one namespace in each creator step, the suborg namespace and its preview",
  );
});
