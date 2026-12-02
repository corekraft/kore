import { platformPlan, type Environment } from "../config/index.js";
import type { SignInPaths } from "./signin-program.js";
import type { SignInTarget } from "./signin-check.js";

export const goldenPathSignInPaths: SignInPaths = {
  startPath: "/oauth2/authorization/golden-path",
  signedInCallPath: "/api/whoami",
  anonymousPath: "/api/whoami",
};

const dnsLabel = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function goldenPathSignInTarget(
  environment: Environment,
  service: string,
): SignInTarget {
  if (!dnsLabel.test(service)) {
    throw new Error(
      `KORE_SIGNIN_SERVICE must be one DNS label (lowercase letters, digits and hyphens, at most 63 characters, no dots), such as golden-path-example; got '${service}'`,
    );
  }
  const { domain, organizationId } = platformPlan(environment);
  return {
    host: `${service}.${organizationId}.${domain}`,
    realm: "platform",
    paths: goldenPathSignInPaths,
  };
}
