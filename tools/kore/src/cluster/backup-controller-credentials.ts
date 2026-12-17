import { join } from "node:path";
import {
  featureEnabled,
  keychainSecretReadFlag,
  type Environment,
} from "../config/index.js";
import { sopsRunOptions, type Runner } from "../runtime/index.js";
import { credentialFromDocument } from "./backup-credentials.js";
import type { S3Credentials } from "./backup-s3.js";

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function controllerDocument(
  root: string,
  environment: string,
  name: string,
): string {
  return join(
    root,
    "infra/environments",
    environment,
    "controller-secrets",
    `${name}.enc.yaml`,
  );
}

export async function controllerCredentials(
  runner: Runner,
  root: string,
  environment: Pick<Environment, "name" | "features">,
  name: string,
  rerun: string,
): Promise<S3Credentials> {
  const path = controllerDocument(root, environment.name, name);
  const decrypt = await sopsRunOptions(
    runner,
    {
      environment: environment.name,
      keychain: featureEnabled(environment, keychainSecretReadFlag),
    },
    { capture: true },
  );
  let text: string;
  try {
    text = (
      await runner.run(
        "sops",
        ["--decrypt", "--output-type", "json", path],
        decrypt,
      )
    ).stdout;
  } catch (error) {
    throw new Error(
      `could not decrypt ${path}: ${errorText(error)}; check that SOPS_AGE_KEY_FILE holds this environment's age identity and that the document exists, then rerun ${rerun}`,
    );
  }
  return credentialFromDocument(text, name, path).credentials;
}
