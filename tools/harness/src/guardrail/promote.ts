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
  commented(issue: string, marker: string): Promise<boolean>;
  comment(issue: string, body: string): Promise<unknown>;
  activations(): Promise<readonly string[]>;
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

const marker = (label: string, loosened: number): string =>
  `<!-- guardrail-promote: ${label} after ${loosened} loosenings -->`;

function body(rule: string, mark: string, evidence: Evidence): string {
  return [
    mark,
    `### The loop moves guardrail \`${rule}\` from audit to enforce`,
    "",
    `- Fired: ${evidence.fired}`,
    `- Heeded: ${evidence.heeded}`,
    `- Overridden: ${evidence.overridden}`,
    `- False positives: ${evidence.falsePositives}`,
    "",
    "ADR 0215 lets the loop do this on a clean audit window. It takes effect once the pull request carrying the inventory change merges. Only the owner moves a guardrail back.",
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

  private async history(rule: string, label: string) {
    const done = await this.ports.activations();
    const loosening = requestLabel(rule, "enforce", "audit");
    return {
      loosened: done.filter((each) => each === loosening).length,
      recorded: done.lastIndexOf(label) > done.lastIndexOf(loosening),
    };
  }

  private async announce(
    issue: string,
    mark: string,
    text: string,
  ): Promise<void> {
    const signed = signedBody(this.ports.env, "guardrail promote", text);
    if ("error" in signed) {
      throw new GuardrailError(signed.error);
    }
    if (!(await this.ports.commented(issue, mark))) {
      await this.ports.comment(issue, signed.body);
    }
  }

  private async record(rule: string, label: string): Promise<void> {
    const written = await this.ports.recordEvent(label, this.ports.idea.number);
    if (!written.ok) {
      throw new GuardrailError(
        `${rule} stays in audit, since its ledger event was rejected: ${written.message}. Fix the ledger, then rerun the same command.`,
      );
    }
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
    const label = requestLabel(rule, "audit", "enforce");
    const { loosened, recorded } = await this.history(rule, label);
    const mark = marker(label, loosened);
    await this.announce(issue, mark, body(rule, mark, evidence));
    if (!recorded) {
      await this.record(rule, label);
    }
    const edited = withMode(this.ports.inventoryText, rule, "enforce");
    if (guardrail.deny !== undefined) {
      await this.ports.syncDeny(parseInventory(edited));
    }
    await this.ports.writeInventory(edited);
    return { ...result, promoted: true };
  }
}
