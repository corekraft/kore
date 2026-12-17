import { X509Certificate } from "node:crypto";
import { join } from "node:path";

const certificateFile = "sealed-secrets-cert.pem";

export function controllerCertificatePath(environment: string): string {
  return join("infra/environments", environment, certificateFile);
}

export function assertCurrentCertificate(
  pem: string,
  path: string,
  now: Date,
): void {
  let certificate: X509Certificate;
  try {
    certificate = new X509Certificate(pem);
  } catch {
    throw new Error(
      `the file ${path} is not a PEM certificate: export the controller certificate again, as the runbook Enter an application secret says, and commit it`,
    );
  }
  if (new Date(certificate.validTo).getTime() < now.getTime()) {
    throw new Error(
      `the controller certificate at ${path} expired on ${certificate.validTo}: export the current certificate from the controller again, as the runbook Enter an application secret says, and commit it`,
    );
  }
}
