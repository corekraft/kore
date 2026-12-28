import assert from "node:assert/strict";
import test from "node:test";
import { checkBackstageDelivery, localSetup } from "../testing/index.js";
import { live } from "./identity-live.js";

const service = process.env.KORE_BACKSTAGE_SERVICE;

test(
  "a signed-in operator sees a delivered Service in Backstage with its Argo CD Application and its workload's rollout",
  live,
  async () => {
    if (service === undefined || service === "") {
      throw new Error(
        "set KORE_BACKSTAGE_SERVICE to the delivered Service's name, such as golden-path-example",
      );
    }
    const { repository, runner } = await localSetup();
    const result = await checkBackstageDelivery(repository, runner, service);
    console.log(JSON.stringify(result));
    assert.deepEqual(
      result.assertions.map((assertion) => assertion.name),
      [
        "backstage identity carries the operators group",
        "catalog lists the delivered service",
        "kubernetes read returns the service's Argo CD Application with its sync and health",
        "kubernetes read returns the service's workload with its rollout",
      ],
    );
    for (const assertion of result.assertions) {
      assert.equal(assertion.ok, true, assertion.name);
    }
  },
);
