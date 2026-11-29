import { describe, expect, it } from "vitest";
import { EVIDENCE_RULES } from "./schema-evidence.js";
import { HOOK_TIME_RULES } from "./schema-hook-time.js";
import { HOST_RULES } from "./schema-host.js";
import { PAYLOAD_RULES } from "./schema-payload.js";
import { ROLLOUT_RULES } from "./schema-rollout.js";

describe("the payload rules", () => {
  it("are the host-sample rules, then the hook.time rules, then the platform.rolled-out rules, then the judge-evidence rules, so each payload field is an allowed ledger field", () => {
    expect(PAYLOAD_RULES).toEqual([
      ...HOST_RULES,
      ...HOOK_TIME_RULES,
      ...ROLLOUT_RULES,
      ...EVIDENCE_RULES,
    ]);
    expect(PAYLOAD_RULES.map((rule) => rule.field)).toEqual([
      "load",
      "memory",
      "swap",
      "sessions",
      "platform",
      "hook",
      "cpuMs",
      "environment",
      "tag",
      "chartLock",
      "imageLock",
      "charts",
      "head",
    ]);
  });
});
