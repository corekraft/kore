import { foreignCertificateNames, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { serviceRecords } from "./golden-path-delivery-database-claims.js";

export async function claimedNameValues(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<{ claimedNames?: Record<string, string[]> }> {
  const golden = repository.goldenPathDelivery;
  if (
    repository.environment.features?.["service-listener-sets"] !== true ||
    golden === undefined
  ) {
    return {};
  }
  const claimedNames: Record<string, string[]> = {};
  for (const record of await serviceRecords(repository, runner, revision)) {
    const names = foreignCertificateNames(
      [{ ...record, gateway: record.gateway, hostnames: record.hostnames }],
      golden.ingress.platformDomain,
    );
    if (names.length === 0) {
      continue;
    }
    if (repository.environment.gateways?.external === undefined) {
      throw new Error(
        `${record.file}: ${record.name} claims ${names.join(", ")} on the external Gateway, but environment ${repository.environment.name} declares no gateways.external: declare gateways.external in the environment, or remove the claimed name`,
      );
    }
    claimedNames[record.name] = names;
  }
  return Object.keys(claimedNames).length === 0 ? {} : { claimedNames };
}
