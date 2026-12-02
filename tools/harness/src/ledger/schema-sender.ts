import type { Kind } from "./schema.js";

const SEND_KINDS: readonly Kind[] = ["session.send"];

const NAME = /^[\w.:/#@-]{1,128}$/;
const NAME_HINT = "must be 1-128 letters, digits or . _ : / # @ -";

export const HANDOVER_REASONS = [
  "reserved-item",
  "needs-info-idea",
  "third-send-back",
  "owner-request",
  "flag-activation",
  "unmapped-message",
] as const;
export type HandoverReason = (typeof HANDOVER_REASONS)[number];

export const SENDER_RULES = [
  {
    field: "senderRole",
    check: (v: unknown) => typeof v === "string" && NAME.test(v),
    hint: NAME_HINT,
    kinds: SEND_KINDS,
    optional: true,
  },
  {
    field: "senderName",
    check: (v: unknown) => typeof v === "string" && NAME.test(v),
    hint: NAME_HINT,
    kinds: SEND_KINDS,
    optional: true,
  },
  {
    field: "handover",
    check: (v: unknown) => HANDOVER_REASONS.includes(v as HandoverReason),
    hint: `must be one of ${HANDOVER_REASONS.join(", ")}`,
    kinds: SEND_KINDS,
    optional: true,
  },
] as const;
