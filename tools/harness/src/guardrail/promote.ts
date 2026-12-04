import { signedBody } from "../sender/index.js";
import { withMode } from "./edit.js";
import { requestEvidence, type Evidence } from "./evidence.js";
import {
  GuardrailError,
  INVENTORY_PATH,
  parseInventory,
  type Inventory,
} from "./inventory.js";
import { requestLabel } from "./request.js";

export interface PromotePorts {
  inventory: Inventory;
  inventoryText: string;
  idea: { number: string; issue?: string };
  env: Readonly<Record<string, string | undefined>>;
  writeInventory(text: string): Promise<void>;
  syncDeny(inventory: Inventory): Promise<void>;
  comment(issue: string, body: string): Promise<unknown>;
  recordEvent(
    label: string,
    idea: string,
  ): Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface PromoteInput {
  rule: string;
  scan: unknown;
  falsePositives: number;
}

export interface PromoteResult {
  rule: string;
  idea: string;
  issue: string;
  evidence: Evidence;
  promoted: boolean;
  reason?: string;
}

function body(rule: string, evidence: Evidence): string {
  return [
    `### The loop moved guardrail \`${rule}\` from audit to enforce`,
    "",
    `- Fired: ${evidence.fired}`,
    `- Heeded: ${evidence.heeded}`,
    `- Overridden: ${evidence.overridden}`,
    `- False positives: ${evidence.falsePositives}`,
    "",
    "ADR 0215 lets the loop do this on a clean audit window. Only the owner moves a guardrail back.",
  ].join("\n");
}

export class GuardrailPromote {
  constructor(private readonly ports: PromotePorts) {}

  private check(rule: string) {
    const { idea, inventory } = this.ports;
    const found = inventory.guardrails.find((g) => g.rule === rule);
    if (found === undefined) {
      throw new GuardrailError(
        `No guardrail "${rule}" in ${INVENTORY_PATH}. Run \`harness guardrail status\` for the rule names.`,
      );
    }
    if (found.mode !== "audit") {
      throw new GuardrailError(
        `Guardrail "${rule}" is already in enforce mode. The loop only moves audit to enforce; any other change is the owner's, through \`harness guardrail request\`.`,
      );
    }
    if (idea.issue === undefined) {
      throw new GuardrailError(
        `Idea ${idea.number} has no issue, so there is nowhere to say what changed. Open one with \`harness idea sync\`, then rerun.`,
      );
    }
    return { guardrail: found, issue: idea.issue };
  }

  async promote(input: PromoteInput): Promise<PromoteResult> {
    const { rule, scan, falsePositives } = input;
    const { guardrail, issue } = this.check(rule);
    const { idea } = this.ports;
    const evidence = requestEvidence(scan, rule, "audit", falsePositives);
    const result = { rule, idea: idea.number, issue, evidence };
    if (
      evidence.classification !== "promotable" ||
      evidence.falsePositives > 0
    ) {
      return {
        ...result,
        promoted: false,
        reason: `The audit window of "${rule}" is not clean (${evidence.classification}, ${evidence.falsePositives} false positives), so it stays in audit.`,
      };
    }
    const signed = signedBody(
      this.ports.env,
      "guardrail promote",
      body(rule, evidence),
    );
    if ("error" in signed) {
      throw new GuardrailError(signed.error);
    }
    const text = withMode(this.ports.inventoryText, rule, "enforce");
    const changed = parseInventory(text);
    await this.ports.writeInventory(text);
    if (guardrail.deny !== undefined) {
      await this.ports.syncDeny(changed);
    }
    const label = requestLabel(rule, "audit", "enforce");
    const written = await this.ports.recordEvent(label, idea.number);
    if (!written.ok) {
      throw new GuardrailError(
        `${rule} is now in enforce mode, but its ledger event was rejected: ${written.message}. Record it with \`harness ledger record --kind guardrail.activated --label ${label} --idea ${idea.number}\`.`,
      );
    }
    await this.ports.comment(issue, signed.body);
    return { ...result, promoted: true };
  }
}
