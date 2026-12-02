import {
  gatewayEntryPort,
  keycloakHostname,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { pinnedBrowserImage, runHeadlessBrowser } from "./headless-browser.js";
import {
  assertionsOf,
  withSignInTestUser,
  type SignInResult,
  type SignInTarget,
} from "./signin-check.js";
import { signInTokenProgram } from "./signin-token-program.js";

export async function checkSessionTokens(
  repository: Repository,
  runner: Runner,
  target: SignInTarget,
): Promise<SignInResult> {
  const { paths } = target;
  if (paths === undefined) {
    throw new Error(
      `the token check needs the target's own sign-in paths, such as a golden-path Service's; ${target.host} has none`,
    );
  }
  return withSignInTestUser(
    repository,
    runner,
    target.realm,
    async (username, password) => {
      const reply = await runHeadlessBrowser(runner, {
        image: pinnedBrowserImage,
        program: signInTokenProgram({
          host: target.host,
          keycloakHost: keycloakHostname(repository.environment),
          port: gatewayEntryPort,
          username,
          password,
          paths,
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
