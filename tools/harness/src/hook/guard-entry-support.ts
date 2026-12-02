import type { Verdict } from "./guard-verdict.js";

export const blockVerdict = (rule: string, reason: string): Verdict => ({
  action: "block",
  rule,
  message: `[guard:${rule}] ${reason}`,
});
