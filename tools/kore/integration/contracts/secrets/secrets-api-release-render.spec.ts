import { expect, test } from "vitest";
import {
  brokenReleaseRenders,
  checkSecretsApiRelease,
  otherMapping,
  podAnnotation,
  releaseRules,
  renderSecretsApi,
} from "./secrets-api-release-render-support.js";

const mappingChecksum = "checksum/mapping";

test("the real workload chart, rendered with made-up values, meets the release contract", async () => {
  expect(await checkSecretsApiRelease(await renderSecretsApi())).toEqual([]);
});

test("a release rendered behind the flag off also meets the release contract", async () => {
  expect(
    await checkSecretsApiRelease(await renderSecretsApi({ flag: "off" })),
  ).toEqual([]);
});

test("a change of the mapping changes the checksum on the pod template, so the pods restart", async () => {
  const before = podAnnotation(await renderSecretsApi(), mappingChecksum);
  const after = podAnnotation(
    await renderSecretsApi({}, otherMapping),
    mappingChecksum,
  );
  expect(before).toMatch(/^[0-9a-f]{64}$/);
  expect(after).not.toBe(before);
});

test("the same mapping renders the same checksum on the pod template", async () => {
  expect(podAnnotation(await renderSecretsApi(), mappingChecksum)).toBe(
    podAnnotation(await renderSecretsApi(), mappingChecksum),
  );
});

test("the contract refuses a render that holds no secrets-api Deployment", async () => {
  expect(await checkSecretsApiRelease("kind: Service")).toEqual([
    releaseRules.deployment,
  ]);
});

test.each(brokenReleaseRenders)(
  "the contract refuses a render that $description",
  async ({ values, breaks }) => {
    const violations = await checkSecretsApiRelease(
      await renderSecretsApi(values),
    );
    expect(violations).toContainEqual(expect.stringContaining(breaks));
  },
);
