import { describe, expect, test } from "vitest";
import { applyVaultStack } from "./openbao-local-login-stack.js";
import { optionsFor, stackWith } from "./openbao-local-login-stack-support.js";

describe("applyVaultStack: the second plan after the apply", () => {
  test("accepts a second plan with no changes", async () => {
    const { runner } = stackWith({ actions: [["create"]], secondPlanCode: 0 });

    const result = await applyVaultStack(optionsFor(runner, true));

    expect(result).toEqual({
      applied: true,
      summary: "applied 1 changes; the second plan is empty",
    });
  });

  test("refuses when the second plan changes a resource", async () => {
    const { runner } = stackWith({
      actions: [["create"]],
      secondPlanCode: 2,
      secondChanges: [{ address: "vault_mount.secret", actions: ["update"] }],
    });

    await expect(applyVaultStack(optionsFor(runner, true))).rejects.toThrow(
      "The second plan after the apply still changes vault_mount.secret (update).",
    );
  });

  test("accepts a second plan whose only change is the replace of the apply gate", async () => {
    const { runner } = stackWith({
      actions: [["create"]],
      secondPlanCode: 2,
      secondChanges: [
        { address: "terraform_data.apply_gate", actions: ["delete", "create"] },
      ],
    });

    const result = await applyVaultStack(optionsFor(runner, true));

    expect(result).toEqual({
      applied: true,
      summary: "applied 1 changes; the second plan is empty",
    });
  });

  test("refuses a second plan that replaces another terraform_data resource", async () => {
    const { runner } = stackWith({
      actions: [["create"]],
      secondPlanCode: 2,
      secondChanges: [
        { address: "terraform_data.other_gate", actions: ["delete", "create"] },
      ],
    });

    await expect(applyVaultStack(optionsFor(runner, true))).rejects.toThrow(
      /still changes terraform_data\.other_gate \(delete\+create\)/,
    );
  });

  test("reads the second plan from a plan file, not from its text", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, true));

    const second = recorded.find(({ line }) =>
      line.includes("-detailed-exitcode"),
    );
    expect(second?.line).toContain("-out=/scratch/second-plan.tfplan");
    expect(
      recorded.some(
        ({ line }) => line.includes(" show ") && line.includes("second-plan"),
      ),
    ).toBe(true);
  });

  test("fails with the exit code of the second plan when that plan itself fails", async () => {
    const { runner } = stackWith({ actions: [["create"]], secondPlanCode: 1 });

    await expect(applyVaultStack(optionsFor(runner, true))).rejects.toThrow(
      "the second plan after the apply failed with exit code 1",
    );
  });
});
