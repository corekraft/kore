import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const previousAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@5bc4b7124cb2be0ab3e4c500dca089fe8756cd51";
const middleAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@dd2330f6291334ae196c47bc44d06eaca5ce8bb8";
const currentAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@230ed42ce8b417f70d8d05d2c4c294bf8e070ffd";

function withoutAppSubjects(
  values: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  const trust = values?.["trust"];
  if (values === undefined || typeof trust !== "object" || trust === null) {
    return values;
  }
  return {
    ...values,
    trust: Object.fromEntries(
      Object.entries(trust).filter(([key]) => key !== "appSubjects"),
    ),
  };
}

function appSubjectsOf(values: Record<string, unknown> | undefined): unknown {
  const trust = values?.["trust"];
  return typeof trust === "object" && trust !== null && "appSubjects" in trust
    ? trust.appSubjects
    : undefined;
}

test("the nonprod and prod overlays read their own image-policy values, a copy of the vps trust plus the three app subjects", async () => {
  const vps = await loadRepository("vps");
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    const paths =
      repository.environment.componentValues?.["kore-image-policy"] ?? [];
    assert.deepEqual(paths, [
      `infra/environments/${name}/values/image-policy.yaml`,
    ]);
    assert.deepEqual(
      withoutAppSubjects(repository.imageTrustValues),
      withoutAppSubjects(vps.imageTrustValues),
      name,
    );
    assert.deepEqual(
      appSubjectsOf(repository.imageTrustValues),
      [previousAppSubject, middleAppSubject, currentAppSubject],
      name,
    );
  }
});
