import {
  featureEnabled,
  foreignCertificateName,
  type Component,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const platformCertificateComponent = "kore-local-tls";

const serviceListenerSetsFlag = "service-listener-sets";

export const foreignCertificatePrefix = "certificate/foreign-";

const challengesPath = "challenges.acme.cert-manager.io";
const challengeLines = `jsonpath={range .items[*]}{.spec.dnsName}{"\\t"}{.status.reason}{"\\n"}{end}`;

const dnsCause = /no such host|NXDOMAIN|server misbehaving/i;
const unreachableCause =
  /connection refused|i\/o timeout|no route to host|dial tcp|connection reset/i;
const unservedCause = /wrong status code|invalid response|unexpected/i;

export function foreignCertificateResources(
  repository: Pick<Repository, "foreignNames"> & {
    environment: Pick<Environment, "features">;
  },
  component: Pick<Component, "name">,
): string[] {
  if (component.name !== platformCertificateComponent) {
    return [];
  }
  if (featureEnabled(repository.environment, serviceListenerSetsFlag)) {
    return [];
  }
  return (repository.foreignNames ?? []).map(
    (host) => `certificate/${foreignCertificateName(host)}`,
  );
}

interface Diagnosis {
  readonly cause: string;
  readonly fix: string;
}

function diagnose(host: string, reason: string | undefined): Diagnosis {
  if (reason === undefined) {
    return {
      cause: "no challenge exists yet, so its Certificate has not started",
      fix: "Fix: read the platform's Certificates with kubectl describe certificates, then run kore platform up again.",
    };
  }
  if (dnsCause.test(reason)) {
    return {
      cause: `the public DNS of ${host} does not resolve to the platform`,
      fix: `Fix: at the DNS provider of ${host}, create an A record for ${host} that points at the platform's external address (ADR 0160), then run kore platform up again.`,
    };
  }
  if (unreachableCause.test(reason)) {
    return {
      cause: `port 80 of the platform's external address cannot be reached for ${host}`,
      fix: `Fix: open port 80 on the platform's external Gateway, so the HTTP-01 challenge for ${host} can reach it, then run kore platform up again.`,
    };
  }
  if (unservedCause.test(reason)) {
    return {
      cause: `${host} reaches the platform but the challenge path is not served`,
      fix: `Fix: check the external Gateway's HTTP listener and the solver HTTPRoute for ${host}, then run kore platform up again.`,
    };
  }
  return {
    cause: `the ACME challenge for ${host} did not pass`,
    fix: `Fix: read the challenge for ${host} with kubectl describe challenges, then run kore platform up again.`,
  };
}

export function foreignCertificateMessage(
  host: string,
  reason: string | undefined,
): string {
  const { cause, fix } = diagnose(host, reason);
  const said = reason === undefined ? "" : ` ACME said: ${reason}`;
  return `foreign name ${host} is not proven: ${cause}. ${fix}${said}`;
}

function reasonFor(listing: string, host: string): string | undefined {
  for (const line of listing.split("\n")) {
    const [dnsName, reason] = line.split("\t");
    if (dnsName === host && reason !== undefined && reason !== "") {
      return reason;
    }
  }
  return undefined;
}

export async function foreignCertificateFailure(
  runner: Runner,
  base: string[],
  resource: string,
  names: readonly string[],
): Promise<string> {
  const host = names.find(
    (name) => `certificate/${foreignCertificateName(name)}` === resource,
  );
  if (host === undefined) {
    return `${resource} is not proven: no service record claims a foreign name for it. Fix: run kore validate, then kore platform up again.`;
  }
  const { stdout } = await runner.run(
    "kubectl",
    [...base, "get", challengesPath, "--output", challengeLines],
    { capture: true },
  );
  return foreignCertificateMessage(host, reasonFor(stdout, host));
}
