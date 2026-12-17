export type ChecklistItem =
  | "diff-scope"
  | "signer-trusted"
  | "signature-and-attestations"
  | "attested-repository"
  | "version-greater"
  | "digest-not-rejected"
  | "registry-holds-digest"
  | "flags-default-off"
  | "safety-pattern";

export type ItemResult =
  | { item: ChecklistItem; verdict: "pass" }
  | {
      item: ChecklistItem;
      verdict: "fail";
      pullRequest: "open";
      reason: string;
    };

export function passed(item: ChecklistItem): ItemResult {
  return { item, verdict: "pass" };
}

export function failed(item: ChecklistItem, reason: string): ItemResult {
  return { item, verdict: "fail", pullRequest: "open", reason };
}
