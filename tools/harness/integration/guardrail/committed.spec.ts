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
      .filter((name) => /^(guard(-[a-z-]+)?|writer-budget)\.ts$/.test(name))
      .filter((name) => !/-(support|verdict)\.ts$/.test(name))
      .map((name) => readFileSync(join(dir, name), "utf8"))
      .join("\n");
    const named = [
      ...source.matchAll(/\b(?:block|warn)\(\s*"([a-z0-9-]+)"/g),
    ].map((m) => m[1] ?? "");
    const byName = (a: string, b: string) => a.localeCompare(b);
    const coded = inventory.guardrails.filter(
      (g) =>
        g.deny === undefined &&
        g.kind !== "ruleset" &&
        g.kind !== "checklist" &&
        g.owner.startsWith("tools/harness/src/hook/"),
    );
    expect(coded.map((g) => g.rule).sort(byName)).toEqual(
      [...new Set(named)].sort(byName),
    );
  });

  it("keeps today's warn rules in audit and the rest enforced", () => {
    expect(auditRuleNames(inventory)).toEqual([
      "append-only",
      "bare-agent-start-hc",
      "bare-glob",
      "evidence-status",
      "factory-budget",
      "flag-activation",
      "flow-limits",
      "graph-check-whole",
      "heavy-run",
      "idea-issue-body",
      "idea-issue-close",
      "idea-outcome",
      "image-digest",
      "judge-activation-entry",
      "judge-app-flag-refusals",
      "judge-charter-review",
      "judge-evidence",
      "judge-guardrail-activation",
      "judge-live-run",
      "judge-loop-challenge",
      "judge-production-turn-on",
      "judge-proof-run",
      "judge-service-flag-key",
      "judge-upstream-gate",
      "kubectl-exec",
      "platform-domain-leak",
      "pr-open-flag-names",
      "process-kill-target",
      "role-bare-comment",
      "role-hc-raw",
      "secret-output",
      "writer-token-budget",
    ]);
  });
});

describe("the secret-output guardrail row", () => {
  it("is in audit mode, so the secret scan reports and refuses nothing", () => {
    const row = committedInventory.guardrails.find(
      (g) => g.rule === "secret-output",
    );
    expect(row?.mode).toBe("audit");
  });
});
