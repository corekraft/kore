import assert from "node:assert/strict";
import test from "node:test";
import {
  findRoot,
  gatewayEntryPort,
  internalGateway,
} from "../config/index.js";
import {
  checkSessionTokens,
  goldenPathSignInOrganization,
  goldenPathSignInTarget,
  localSetup,
} from "../testing/index.js";
import { goldenPathReach } from "./golden-path-reach.live.js";
import { live } from "./identity-live.js";

const service = process.env.KORE_SIGNIN_SERVICE;

test(
  "after a sign-in to a golden-path Service, no token is readable by script or in a URL, and its session cookies are host-only, HttpOnly, Secure and SameSite",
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
    const result = await checkSessionTokens(repository, runner, target);
    console.log(JSON.stringify(result));
    assert.deepEqual(
      result.assertions.map((assertion) => assertion.name),
      [
        "signed-in call succeeds",
        "no token in localStorage",
        "no token in sessionStorage",
        "no token in non-HttpOnly cookies",
        "no token in response bodies visible to the page",
        "no token in URLs or redirects",
        "every session cookie is host-only, HttpOnly, Secure and SameSite",
      ],
    );
    for (const assertion of result.assertions) {
      assert.equal(assertion.ok, true, assertion.name);
    }
  },
);
