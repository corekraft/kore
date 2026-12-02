import { acmeDns01Errors } from "./acme-dns01.js";
import {
  acmeIssuersErrors,
  externalGatewayAcmeIssuersErrors,
} from "./acme-issuers.js";
import { gatewayErrors } from "./gateways.js";
import { externalDnsComponent, externalDnsErrors } from "./external-dns.js";
import { nodeCapacityErrors } from "./node-capacity.js";
import { platformDomainErrors } from "./platform-domain.js";
import { registryAddressErrors } from "./registry-address.js";
import type { Repository } from "./types.js";

export function environmentFieldErrors(repository: Repository): string[] {
  return [
    ...registryAddressErrors(repository),
    ...platformDomainErrors(repository.environment),
    ...gatewayErrors(repository.environment),
    ...nodeCapacityErrors(repository.environment),
    ...externalDnsErrors(
      repository.environment,
      externalDnsComponent,
      process.env,
    ),
    ...acmeDns01Errors(repository.environment, process.env),
    ...acmeIssuersErrors(repository.environment, process.env),
    ...externalGatewayAcmeIssuersErrors(
      repository.environment,
      repository.flags,
    ),
  ];
}
