import { expect, test } from "vitest";
import {
  brokenReleaseRenders,
  checkSecretsApiRelease,
  releaseRules,
  renderSecretsApi,
} from "./secrets-api-release-render-support.js";

test("the real workload chart, rendered with made-up values, meets the release contract", async () => {
  expect(await checkSecretsApiRelease(await renderSecretsApi())).toEqual([]);
});

test("a release rendered behind the flag off also meets the release contract", async () => {
  expect(
    await checkSecretsApiRelease(await renderSecretsApi({ flag: "off" })),
  ).toEqual([]);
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
