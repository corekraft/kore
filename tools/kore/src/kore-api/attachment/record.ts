import type { MemberKind } from "./model.js";

export type AttachmentState = "pending" | "attached" | "failed" | "withdrawn";

export interface AttachmentRecord {
  member: string;
  memberKind: MemberKind;
  environment: string;
  product: string;
  state: AttachmentState;
  withdrawWanted: boolean;
  domain?: string;
}

export type MoveResult =
  { ok: true; record: AttachmentRecord } | { ok: false; reason: string };

const allowedMoves: Record<AttachmentState, readonly AttachmentState[]> = {
  pending: ["attached", "failed", "withdrawn"],
  failed: ["pending", "attached", "withdrawn"],
  attached: ["pending", "withdrawn"],
  withdrawn: ["pending"],
};

export function attachmentKey(record: AttachmentRecord): string {
  return [record.member, record.environment, record.product]
    .map((part) => encodeURIComponent(part))
    .join("/");
}

export function move(
  record: AttachmentRecord,
  to: AttachmentState,
): MoveResult {
  if (record.state === to) {
    return { ok: true, record };
  }
  const allowed = allowedMoves[record.state];
  if (!allowed.includes(to)) {
    return {
      ok: false,
      reason: `An attachment in state ${record.state} cannot move to ${to}. The allowed moves from ${record.state} are: ${allowed.join(", ")}.`,
    };
  }
  return { ok: true, record: { ...record, state: to } };
}
