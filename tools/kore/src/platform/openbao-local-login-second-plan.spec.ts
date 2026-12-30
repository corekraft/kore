import { describe, expect, test } from "vitest";
import type { PlannedChange } from "./openbao-local-login-parse.js";
import { secondPlanRefusal } from "./openbao-local-login-second-plan.js";

const applyGate = "terraform_data.apply_gate";
const managed = "managed";
const data = "data";

describe("the second plan after the apply", () => {
  test("accepts an empty plan", () => {
    expect(secondPlanRefusal([])).toBeUndefined();
  });

  test("accepts a plan whose only change is the replace of the apply gate", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, mode: managed, actions: ["delete", "create"] },
    ];

    expect(secondPlanRefusal(changes)).toBeUndefined();
  });

  test("accepts the replace of the apply gate when OpenTofu lists create before delete", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, mode: managed, actions: ["create", "delete"] },
    ];

    expect(secondPlanRefusal(changes)).toBeUndefined();
  });

  test("accepts a pending read of a data source, because a read changes nothing", () => {
    const changes: PlannedChange[] = [
      {
        address: "data.vault_generic_secret.target",
        mode: data,
        actions: ["read"],
      },
    ];

    expect(secondPlanRefusal(changes)).toBeUndefined();
  });
});

describe("the changes the second plan refuses", () => {
  test("refuses a managed resource that reads, because only a data source may pass by its read", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", mode: managed, actions: ["read"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/vault_mount\.secret/);
  });

  test("refuses a managed create", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", mode: managed, actions: ["create"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(
      /vault_mount\.secret \(create\)/,
    );
  });

  test("refuses a managed update", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", mode: managed, actions: ["update"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(
      /vault_mount\.secret \(update\)/,
    );
  });

  test("refuses a managed delete", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", mode: managed, actions: ["delete"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(
      /vault_mount\.secret \(delete\)/,
    );
  });

  test("refuses the replace of another terraform_data resource", () => {
    const changes: PlannedChange[] = [
      {
        address: "terraform_data.other_gate",
        mode: managed,
        actions: ["delete", "create"],
      },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/terraform_data\.other_gate/);
  });

  test("refuses a plan that replaces the apply gate and also changes another resource", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, mode: managed, actions: ["delete", "create"] },
      {
        address: "vault_policy.kore_suborgs",
        mode: managed,
        actions: ["update"],
      },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/vault_policy\.kore_suborgs/);
  });

  test("refuses a create of the apply gate, because only its replace is the expected change", () => {
    const changes: PlannedChange[] = [
      { address: applyGate, mode: managed, actions: ["create"] },
    ];

    expect(secondPlanRefusal(changes)).toMatch(/terraform_data\.apply_gate/);
  });

  test("names each changed resource and states what passes", () => {
    const changes: PlannedChange[] = [
      { address: "vault_mount.secret", mode: managed, actions: ["update"] },
    ];

    expect(secondPlanRefusal(changes)).toBe(
      "The second plan after the apply still changes vault_mount.secret (update). Only an empty plan passes this check, the replace of terraform_data.apply_gate alone, or a read of a data source alone. Read the changes of the stack's plan and fix the cause before the next apply.",
    );
  });
});
