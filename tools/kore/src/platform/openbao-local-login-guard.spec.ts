import { describe, expect, test } from "vitest";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { StateGuard } from "./openbao-local-login-guard.js";
import {
  cluster,
  memoryFiles,
  token,
} from "./openbao-local-login-proof.fixtures.js";

const plan = "/work/proof/plan.tfplan";

function guardFor(
  runner: ReturnType<typeof cluster>["runner"],
  files = memoryFiles(),
  directory?: string,
): { guard: StateGuard; files: ReturnType<typeof memoryFiles> } {
  const calls = new ProofCalls(runner);
  return {
    guard: new StateGuard(calls, "/repo", "/work/proof", files, directory),
    files,
  };
}

describe("StateGuard.open", () => {
  test("opens a fresh state directory and writes a record when no namespace stands", async () => {
    const { runner } = cluster();
    const { guard, files } = guardFor(runner);

    await guard.open();

    expect(guard.isOpen).toBe(true);
    expect(files.directories.has("/work/proof")).toBe(true);
    expect(files.texts.has("/work/proof/record.json")).toBe(true);
  });

  test("refuses an existing namespace that no record says this proof made, and changes nothing", async () => {
    const { runner } = cluster({ namespaceExists: true });
    const { guard, files } = guardFor(runner);

    await expect(guard.open()).rejects.toThrow(
      /no record of an earlier run says that this proof made it/,
    );
    expect(guard.isOpen).toBe(false);
    expect(files.directories.size).toBe(0);
  });

  test("opens an existing namespace when the record says this run made it", async () => {
    const { runner } = cluster({ namespaceExists: true });
    const files = memoryFiles({
      "/work/proof/record.json": JSON.stringify({
        namespaceMadeByRun: true,
        passed: [],
      }),
    });
    const { guard } = guardFor(runner, files);

    await guard.open();

    expect(guard.isOpen).toBe(true);
  });
});

describe("StateGuard: the record", () => {
  test("marks a step passed in the record once the record is open", async () => {
    const { runner } = cluster();
    const { guard, files } = guardFor(runner);
    await guard.open();

    await guard.markPassed("make-seal-key");

    expect(guard.hasPassed("make-seal-key")).toBe(true);
    expect(files.texts.get("/work/proof/record.json")).toContain(
      "make-seal-key",
    );
  });

  test("refuses to mark a step before the record is open", async () => {
    const { runner } = cluster();
    const { guard } = guardFor(runner);

    await expect(guard.markPassed("make-seal-key")).rejects.toThrow(/not open/);
  });
});

describe("StateGuard.refuseIn", () => {
  test("refuses a plan that holds the login token, and does not print the token", async () => {
    const { runner } = cluster({ planHoldsToken: true });
    const { guard } = guardFor(runner);

    const failure = await guard.refuseIn(plan, [token]).then(
      () => "",
      (error: Error) => error.message,
    );

    expect(failure).toMatch(/holds the login token or a recovery share/);
    expect(failure).not.toContain(token);
  });

  test("lets through a plan that holds no held value", async () => {
    const { runner } = cluster();
    const { guard } = guardFor(runner);

    await expect(guard.refuseIn(plan, [token])).resolves.toBeUndefined();
  });

  test("shows the stack in the directory the guard was given", async () => {
    const { runner, calls } = cluster();
    const { guard } = guardFor(
      runner,
      memoryFiles(),
      "infra/tofu/stacks/credential-provider",
    );

    await guard.refuseIn(plan, []);

    expect(
      calls.some((call) =>
        call.args.includes(
          "-chdir=/repo/infra/tofu/stacks/credential-provider",
        ),
      ),
    ).toBe(true);
  });
});

describe("StateGuard.refuseHeld", () => {
  test("checks nothing when no plan or state file stands", async () => {
    const { runner, calls } = cluster({ planHoldsToken: true });
    const { guard } = guardFor(runner);

    await guard.refuseHeld([token]);

    expect(calls.some((call) => call.args.includes("show"))).toBe(false);
  });

  test("refuses when a plan that stands holds the token", async () => {
    const { runner } = cluster({ planHoldsToken: true });
    const { guard } = guardFor(runner, memoryFiles({ [plan]: "{}" }));

    await expect(guard.refuseHeld([token])).rejects.toThrow(
      /holds the login token or a recovery share/,
    );
  });
});
