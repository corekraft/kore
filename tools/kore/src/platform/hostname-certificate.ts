import type { Runner } from "../runtime/index.js";

const readyLine = `jsonpath={.status.conditions[?(@.type=="Ready")].status}{"\\t"}{.spec.issuerRef.name}{"\\t"}{.status.conditions[?(@.type=="Ready")].message}`;
const challengesPath = "challenges.acme.cert-manager.io";
const challengeLines = `jsonpath={range .items[*]}{.spec.dnsName}{"\\t"}{.status.reason}{"\\n"}{end}`;
const noAcmeError =
  "no ACME error is recorded on the Certificate or its challenge";

export type CertificateFact =
  | { hostname: string; state: "ready"; issuer: string }
  | { hostname: string; state: "not-ready"; acmeError: string };

function challengeReason(
  listing: string,
  hostname: string,
): string | undefined {
  for (const line of listing.split("\n")) {
    const [dnsName, reason] = line.split("\t");
    if (dnsName === hostname && reason !== undefined && reason !== "") {
      return reason;
    }
  }
  return undefined;
}

export async function hostnameCertificate(
  runner: Runner,
  base: readonly string[],
  hostname: string,
  resource: string,
): Promise<CertificateFact> {
  const { stdout } = await runner.run(
    "kubectl",
    [...base, "get", resource, "--output", readyLine],
    { capture: true },
  );
  const [ready, issuer = "", ...message] = stdout.trim().split("\t");
  if (ready === "True") {
    return { hostname, state: "ready", issuer };
  }
  const listing = await runner.run(
    "kubectl",
    [...base, "get", challengesPath, "--output", challengeLines],
    { capture: true },
  );
  const reason =
    challengeReason(listing.stdout, hostname) ?? message.join("\t").trim();
  return {
    hostname,
    state: "not-ready",
    acmeError: reason === "" ? noAcmeError : reason,
  };
}
