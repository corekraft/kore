import { isReleaseAutomationSigner } from "../images/index.js";

function declaredSigners(lock: unknown): unknown[] {
  if (
    typeof lock !== "object" ||
    lock === null ||
    !("authorizedSigners" in lock)
  ) {
    return [];
  }
  return Array.isArray(lock.authorizedSigners) ? lock.authorizedSigners : [];
}

export function isReleaseLock(lock: unknown): boolean {
  const signers = declaredSigners(lock);
  return (
    signers.length > 0 &&
    signers.every(
      (signer) =>
        typeof signer === "string" && isReleaseAutomationSigner(signer),
    )
  );
}

export function describeSigners(lock: unknown): string {
  const signers = declaredSigners(lock);
  return signers.length === 0 ? "no signer" : signers.map(String).join(", ");
}
