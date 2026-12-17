import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export function checkSignerTrusted(
  signer: string,
  trustList: readonly string[],
): ItemResult {
  if (trustList.includes(signer)) {
    return passed("signer-trusted");
  }
  const listed =
    trustList.length === 0
      ? "the trust list is empty, so no signer is trusted"
      : "the signer is not one of the exact subjects on the trust list";
  return failed(
    "signer-trusted",
    `the signer ${signer} is not trusted: ${listed}. To fix: sign the digest with the platform's app images workflow, whose exact subject is on the trust list, then attest it again`,
  );
}
