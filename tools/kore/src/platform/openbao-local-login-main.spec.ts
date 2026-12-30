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

  test("refuses --remove, which the proof no longer takes, and exits 2 without a run", async () => {
    const command = commandWith(async () => "planned");

    const code = await runProofCommand(["--remove"], command);

    expect(code).toBe(2);
    expect(command.run).not.toHaveBeenCalled();
  });

  test("runs the proof with apply set when --apply is given", async () => {
    const command = commandWith(async () => "applied");

    await runProofCommand(["--apply"], command);

    expect(command.run).toHaveBeenCalledWith(
      expect.objectContaining({ apply: true }),
    );
  });

  test("runs the proof without apply when no flag is given", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand([], command);

    expect(command.run).toHaveBeenCalledWith(
      expect.objectContaining({ apply: false }),
    );
  });
});

describe("runProofCommand: the outcome", () => {
  test("says the plan is printed and nothing applied, and exits 0", async () => {
    const command = commandWith(async () => "planned");

    const code = await runProofCommand([], command);

    expect(code).toBe(0);
    expect(command.print).toHaveBeenCalledWith(
      "The plan is printed and nothing is applied. Read it, then rerun with --apply for the first apply.",
    );
  });

  test("tells no reader to remove a namespace, a release or a volume after a plan", async () => {
    const command = commandWith(async () => "planned");

    await runProofCommand([], command);

    const printed = command.print.mock.calls.map(([line]) => line).join("\n");
    expect(printed).not.toMatch(/remove|delete|uninstall/i);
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
