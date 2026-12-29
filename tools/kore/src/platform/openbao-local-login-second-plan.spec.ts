import { describe, expect, test } from "vitest";
import type { PlannedChange } from "./openbao-local-login-parse.js";
import { secondPlanRefusal } from "./openbao-local-login-second-plan.js";

const applyGate = "terraform_data.apply_gate";

describe("the second plan after the apply", () => {
  test("accepts an empty plan", () => {
    expect(secondPlanRefusal([])).toBeUndefined();
  });

  test("accepts a plan whose only change is the replace of the apply gate", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, actions: ["delete", "create"] },
    ];

    expect(secondPlanRefusal(changes)).toBeUndefined();
  });

  test("accepts the replace of the apply gate when OpenTofu lists create before delete", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, actions: ["create", "delete"] },
    ];

    expect(secondPlanRefusal(changes)).toBeUndefined();
  });

  test("refuses a plan that updates a resource other than the apply gate", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", actions: ["update"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/vault_mount\.secret/);
  });

  test("refuses the replace of another terraform_data resource", () => {
    const changes: PlannedChange[] = [
      { address: "terraform_data.other_gate", actions: ["delete", "create"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/terraform_data\.other_gate/);
  });

  test("refuses a plan that replaces the apply gate and also changes another resource", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, actions: ["delete", "create"] },
      { address: "vault_policy.kore_suborgs", actions: ["update"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/vault_policy\.kore_suborgs/);
  });

  test("refuses a create of the apply gate, because only its replace is the expected change", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, actions: ["create"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/terraform_data\.apply_gate/);
  });

  test("names each changed resource and states what passes", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", actions: ["update"] },
    ];

    expect(secondPlanRefusal(changes)).toBe(
      "The second plan after the apply still changes vault_mount.secret (update). Only an empty plan passes this check, or the replace of terraform_data.apply_gate alone. Read the changes of the stack's plan and fix the cause before the next apply.",
    );
  });
});
