import { join } from "node:path";
import {
  acmeDns01Flag,
  acmeDns01TokenCheckFlag,
  featureEnabled,
} from "./features.js";
import { exists } from "./files.js";
import type { Repository } from "./types.js";

export const acmeDns01TokenDocument = "cloudflare-acme-dns01.enc.yaml";

export async function acmeDns01TokenDocumentErrors(
  repository: Repository,
): Promise<string[]> {
  const { environment, root } = repository;
  if (
    !featureEnabled(environment, acmeDns01Flag) ||
    !featureEnabled(environment, acmeDns01TokenCheckFlag)
  ) {
    return [];
  }
  const path = `infra/environments/${environment.name}/secrets/${acmeDns01TokenDocument}`;
  if (await exists(join(root, path))) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${acmeDns01Flag}, which needs the token document ${path}, and that file is missing; make the file with the sops decrypt-and-encrypt pipe and commit it, or turn ${acmeDns01Flag} off in the ${environment.name} environment overlay`,
  ];
}
