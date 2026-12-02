import {
  gatewayEntryPort,
  keycloakHostname,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backstageDeliveryProgram } from "./backstage-delivery-program.js";
import { pinnedBrowserImage, runHeadlessBrowser } from "./headless-browser.js";
import {
  assertionsOf,
  backstageSignInTarget,
  withSignInTestUser,
  type SignInResult,
} from "./signin-check.js";

const DNS_LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

export async function checkBackstageDelivery(
  repository: Repository,
  runner: Runner,
  service: string,
): Promise<SignInResult> {
  if (!DNS_LABEL.test(service)) {
    throw new Error(
      `the Backstage delivery check takes a delivered Service's name, one DNS label such as golden-path-example; got "${service}"`,
    );
  }
  const target = backstageSignInTarget(repository);
  return withSignInTestUser(
    repository,
    runner,
    target.realm,
    async (username, password) => {
      const reply = await runHeadlessBrowser(runner, {
        image: pinnedBrowserImage,
        program: backstageDeliveryProgram({
          host: target.host,
          keycloakHost: keycloakHostname(repository.environment),
          port: gatewayEntryPort,
          username,
          password,
          service,
        }),
        secrets: [password],
      });
      const assertions = assertionsOf(reply);
      return {
        passed: assertions.every((assertion) => assertion.ok),
        assertions,
      };
    },
  );
}
