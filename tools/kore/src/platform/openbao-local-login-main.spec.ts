import { describe, expect, test, vi } from "vitest";
import { runProofCommand } from "./openbao-local-login-main.js";

function commandWith(outcome: () => Promise<"applied" | "planned">) {
  return {
    run: vi.fn(outcome),
    print: vi.fn<(line: string) => void>(),
    error: vi.fn<(line: string) => void>(),
  };
}

describe("runProofCommand: the flags", () => {
  test("refuses a flag it does not take, names the one it takes, and exits 2 without a run", async () => {
    const command = commandWith(async () => "planned");

    const code = await runProofCommand(["--dry-run"], command);

    expect(code).toBe(2);
    expect(command.error).toHaveBeenCalledWith(
      expect.stringContaining("No flag named --dry-run"),
    );
    expect(command.run).not.toHaveBeenCalled();
  });

  test("runs the proof with apply set when --apply is given", async () => {
    const command = commandWith(async () => "applied");

    await runProofCommand(["--apply"], command);

    expect(command.run).toHaveBeenCalledWith(
      expect.objectContaining({ apply: true }),
    );
  });

  test("runs the proof with the keeping ending when no flag is given", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand([], command);

    expect(command.run).toHaveBeenCalledWith(
      expect.objectContaining({ remove: false }),
    );
  });

  test("runs the proof with the removing ending only when --remove is given", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand(["--remove"], command);

    expect(command.run).toHaveBeenCalledWith(
      expect.objectContaining({ remove: true }),
    );
  });
});

describe("runProofCommand: the outcome", () => {
  test("says the plan is printed, nothing applied, and that the namespace stays, so a second run needs a new cluster, and exits 0", async () => {
    const command = commandWith(async () => "planned");

    const code = await runProofCommand([], command);

    expect(code).toBe(0);
    expect(command.print).toHaveBeenCalledWith(
      "The plan is printed and nothing is applied. The namespace stays, so a second run needs a new cluster.",
    );
  });

  test("tells no reader to rerun after a plan without --remove", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand([], command);

    const printed = command.print.mock.calls.map(([line]) => line).join("\n");
    expect(printed).not.toMatch(/rerun|run again|run the proof again/);
  });

  test("keeps the rerun line after a plan with --remove, because that run removes the namespace", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand(["--remove"], command);

    expect(command.print).toHaveBeenCalledWith(
      "The plan is printed and nothing is applied. Read it, then rerun with --apply for the first apply.",
    );
  });

  test("says the first login is proved when the stack is applied", async () => {
    const command = commandWith(async () => "applied");

    const code = await runProofCommand(["--apply"], command);

    expect(code).toBe(0);
    expect(command.print).toHaveBeenCalledWith(
      "The first login of OpenBao is proved on k3d-kore-local.",
    );
  });

  test("prints the reason of a failed proof and exits 1", async () => {
    const command = commandWith(async () => {
      throw new Error("the login was refused");
    });

    const code = await runProofCommand([], command);

    expect(code).toBe(1);
    expect(command.error).toHaveBeenCalledWith("the login was refused");
  });
});
