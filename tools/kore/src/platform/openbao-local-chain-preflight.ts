import { featureEnabled } from "../config/index.js";
import { proofContext } from "./openbao-local-login-names.js";

export const chainFlags = ["openbao", "openbao-operator-login"];

export interface PreflightEnvironment {
  name: string;
  features?: Record<string, boolean>;
}

export function checkPreflight(
  environment: PreflightEnvironment,
  currentContext: string,
): void {
  if (currentContext !== proofContext) {
    throw new Error(
      `The current kube context is ${currentContext}, and the chain runs only on ${proofContext}. Nothing is changed. Run kubectl config use-context ${proofContext}, then run the chain again.`,
    );
  }
  for (const flag of chainFlags) {
    if (!featureEnabled(environment, flag)) {
      throw new Error(
        `The flag ${flag} is off in environment ${environment.name}, so the chain changes nothing. Nothing is changed. Turn it on with \`harness flag activate ${flag} --environment ${environment.name}\`, then run the chain again.`,
      );
    }
  }
}
