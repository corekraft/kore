import { CommandError, type RunOptions, type Runner } from "./runner.js";

// security exits 44 when the item is absent (errSecItemNotFound).
const itemNotFoundExit = 44;

export const keychainAccount = "kore";

export const localReferenceTokenService = "kore.local.reference-api-token";

export interface SopsIdentity {
  environment: string;
  keychain: boolean;
}

export function sopsIdentityService(environment: string): string {
  return `kore.sops-age.${environment}`;
}

export async function readKeychainSecret(
  runner: Runner,
  service: string,
): Promise<string> {
  let value = "";
  try {
    value = (
      await runner.run(
        "security",
        ["find-generic-password", "-s", service, "-a", keychainAccount, "-w"],
        { capture: true },
      )
    ).stdout.trim();
  } catch (error) {
    if (
      !(error instanceof CommandError) ||
      error.result.code !== itemNotFoundExit
    ) {
      throw error;
    }
    value = "";
  }
  if (value === "") {
    throw new Error(
      `keychain item ${service} (account ${keychainAccount}) was not found. Create it with \`security add-generic-password -s ${service} -a ${keychainAccount} -w\`, type the value at the prompt, then rerun.`,
    );
  }
  return value;
}

export async function sopsRunOptions(
  runner: Runner,
  identity: SopsIdentity,
  options: RunOptions,
): Promise<RunOptions> {
  if (!identity.keychain) {
    return options;
  }
  const key = await readKeychainSecret(
    runner,
    sopsIdentityService(identity.environment),
  );
  return { ...options, env: { ...process.env, SOPS_AGE_KEY: key } };
}
