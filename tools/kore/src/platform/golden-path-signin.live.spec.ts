import assert from "node:assert/strict";
import test from "node:test";
import {
  findRoot,
  gatewayEntryPort,
  internalGateway,
} from "../config/index.js";
import {
  checkSignIn,
  goldenPathSignInOrganization,
  goldenPathSignInTarget,
  localSetup,
} from "../testing/index.js";
import { goldenPathReach } from "./golden-path-reach.live.js";
import { live } from "./identity-live.js";

const service = process.env.KORE_SIGNIN_SERVICE;

test(
  "a sign-in through Keycloak reaches a delivered golden-path Service, and a request with no sign-in is refused",
  live,
  async () => {
    if (service === undefined || service === "") {
      throw new Error(
        "set KORE_SIGNIN_SERVICE to the delivered golden-path Service's name, such as golden-path-example",
      );
    }
    const { repository, runner } = await localSetup();
    const organization = await goldenPathSignInOrganization(
      await findRoot(),
      repository.environment,
      service,
    );
    const target = goldenPathSignInTarget(
      repository.environment,
      service,
      organization,
    );
    const { kubeContext, name } = repository.environment;
    const gateway = internalGateway(repository.environment);
    const reach = await goldenPathReach(runner, {
      kubeContext,
      namespace: `${service}--${name}`,
      service,
      sharedGateway: { ...gateway, port: gatewayEntryPort },
    });
    assert.equal(
      reach.via,
      "shared",
      `the golden-path Service ${service} has its own Gateway, so its sign-in cannot be checked on the shared Gateway; deliver it with platform-shared-gateway on`,
    );
    const result = await checkSignIn(repository, runner, target);
    console.log(JSON.stringify(result));
    assert.deepEqual(
      result.assertions.map((assertion) => assertion.name),
      ["signed-in call succeeds", "request with no sign-in is refused"],
    );
    for (const assertion of result.assertions) {
      assert.equal(assertion.ok, true, assertion.name);
    }
  },
);
