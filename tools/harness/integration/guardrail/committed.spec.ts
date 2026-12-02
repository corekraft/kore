// The committed guardrail files: the inventory, the settings deny list and the
// guard source, read from the repository. Real files together, so an integration
// spec rather than a unit (moved from the unit specs, not deleted).
// Docs: infra/plans/14-test-tiers.md#step-1-foundations

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INVENTORY_PATH,
  auditRuleNames,
  denyList,
  parseInventory,
} from "../../src/guardrail/index.js";
import { committedInventory } from "../../src/testing/index.js";

const repo = new URL("../../../../", import.meta.url).pathname;

// Today's deny list, written out so a regeneration cannot quietly change it.
const TODAY = [
  "Bash(k3d cluster delete:*)",
  "Bash(k3d * cluster delete*)",
  "Bash(k3d cluster * delete*)",
  "Bash(tofu destroy:*)",
  "Bash(terraform destroy:*)",
  "Bash(helm uninstall:*)",
  "Bash(kubectl delete namespace:*)",
  "Bash(kubectl delete ns:*)",
  "Bash(kore * destroy)",
  "Bash(kore * destroy *)",
  "Bash(./bin/kore * destroy)",
  "Bash(./bin/kore * destroy *)",
  "Read(./.kore/keys/**)",
  "Read(./.kore/state/*token*)",
];

describe("the committed deny list", () => {
  it("equals today's list, and the committed settings deny it exactly", () => {
    expect(denyList(committedInventory)).toEqual(TODAY);
    const settings = JSON.parse(
      readFileSync(`${repo}.claude/settings.json`, "utf8"),
    );
    expect(settings.permissions.deny).toEqual(TODAY);
  });

  it("holds only rules in enforce mode", () => {
    expect(
      committedInventory.guardrails
        .filter((g) => g.deny !== undefined)
        .every((g) => g.mode === "enforce"),
    ).toBe(true);
  });

  it("names the module that generates them as their owner, and it exists", () => {
    for (const g of committedInventory.guardrails.filter((r) => r.deny)) {
      expect(g.owner).toBe("tools/harness/src/guardrail/deny.ts");
      expect(existsSync(`${repo}${g.owner}`)).toBe(true);
    }
  });
});

describe("the committed inventory", () => {
  const inventory = parseInventory(
    readFileSync(join(repo, INVENTORY_PATH), "utf8"),
  );

  it("lists exactly the rules the guard source names", () => {
    const dir = join(repo, "tools/harness/src/hook");
    const source = readdirSync(dir)
      // writer-budget.ts is the writer token budget's rule (idea 0088), read beside the guard files.
      .filter((name) => /^(guard(-[a-z-]+)?|writer-budget)\.ts$/.test(name))
      .filter((name) => !/-(support|verdict)\.ts$/.test(name))
      .map((name) => readFileSync(join(dir, name), "utf8"))
      .join("\n");
    const named = [
      ...source.matchAll(/\b(?:block|warn)\(\s*"([a-z0-9-]+)"/g),
    ].map((m) => m[1] ?? "");
    const byName = (a: string, b: string) => a.localeCompare(b);
    // A deny rule's code is a Claude Code permission rule or the guard's generic matcher, the
    // ruleset's is `harness ruleset sync` and a checklist item's is the judge; none is a block() call.
    // A rule whose owner is a command, not a guard hook (ADR 0147's vps-flag-proof, in flag audit
    // --vps), is enforced by that command and has no block() call either.
    // An audit row whose refusal the guard still emits under another rule's id (#2913): unquotedTag in
    // guard-heredoc-tag.ts emits role-read-only until the owner approves enforce (#2914), so its row names no block() call.
    const EMITTED_UNDER_OTHER_RULE = ["unquoted-heredoc-tag"];
    const coded = inventory.guardrails.filter(
      (g) =>
        g.deny === undefined &&
        g.kind !== "ruleset" &&
        g.kind !== "checklist" &&
        !EMITTED_UNDER_OTHER_RULE.includes(g.rule) &&
        g.owner.startsWith("tools/harness/src/hook/"),
    );
    expect(coded.map((g) => g.rule).sort(byName)).toEqual(
      [...new Set(named)].sort(byName),
    );
  });

  it("keeps today's warn rules in audit and the rest enforced", () => {
    expect(auditRuleNames(inventory)).toEqual([
      "append-only",
      // New in plan 16, Step 4 (#1776): audit until a person activates them.
      "bare-agent-start-hc",
      "bare-glob",
      // New in plan 18 (#2211, ADR 0195): audit until a person activates it.
      "evidence-status",
      "flag-activation",
      // New in plan 18 (#2228, Flow limits): a report rule in audit until a person activates it.
      "flow-limits",
      // New in plan 18 Step 3 (#2200, #2455): a report rule in audit until a person activates it.
      "graph-check-whole",
      "idea-issue-body",
      "idea-issue-close",
      "idea-outcome",
      "image-digest",
      // New in plan 18 Step 7 (#2206, ADR 0195): audit until a person activates it.
      "judge-evidence",
      // New in plan 12 Step 4: starts in audit until a person activates it.
      "judge-guardrail-activation",
      // New in #1620 (ADR 0164): audit until a person activates it.
      "platform-domain-leak",
      "role-hc-raw",
      // New in #2913 (plan 2676, step S1): inert until the owner approves enforce (#2914, ADR 0080).
      "unquoted-heredoc-tag",
      // New in idea 0088 (#1988): a writer past the handoff point warns until a person activates it.
      "writer-token-budget",
    ]);
  });
});
