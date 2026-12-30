import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  execScript,
  repository,
  runnerWith,
} from "./openbao-bootstrap-removal-fixtures.js";

describe("removeOpenBaoBootstrapLogin", () => {
  test("logs in, reads the sanitized state, disables the mount, reads the seal, then sends the same login again, which gets 403", async () => {
    const { runner, run } = runnerWith();

    await removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner);

    const script = execScript(run);
    const loginAt = script.indexOf("login_code");
    const beforeAt = script.indexOf("sanitized_code");
    const disableAt = script.indexOf("auth disable bootstrap");
    const sealAt = script.indexOf("seal_code");
    const secondAt = script.indexOf("second_code");
    expect(loginAt).toBeGreaterThan(-1);
    expect(beforeAt).toBeGreaterThan(loginAt);
    expect(disableAt).toBeGreaterThan(beforeAt);
    expect(sealAt).toBeGreaterThan(disableAt);
    expect(secondAt).toBeGreaterThan(sealAt);
  });

  test("reports the mount removed only after the same login gets 403", async () => {
    const { runner } = runnerWith();

    const outcome = await removeOpenBaoBootstrapLogin(
      repository("k3d-kore-local"),
      runner,
    );

    expect(outcome.status).toBe("removed");
    expect(outcome.message).toMatch(/403/);
  });

  test("deletes the account when the script gives no answer after a good login", async () => {
    const { runner, run } = runnerWith({ seal_code: "" });

    await expect(
      removeOpenBaoBootstrapLogin(repository("kore-nonprod"), runner),
    ).rejects.toThrow(/gave no answer/);
    expect(
      run.mock.calls.some(
        ([, args]) =>
          args.includes("serviceaccount") && args.includes("delete"),
      ),
    ).toBe(true);
  });

  test("removes a mount that a killed run left behind, when its login still works", async () => {
    const { runner, run } = runnerWith({ login_code: "0", mount_code: "0" });

    await removeOpenBaoBootstrapLogin(repository("kore-nonprod"), runner);

    const script = execScript(run);
    expect(script).toContain("auth disable bootstrap");
    expect(script).toContain("second_code=");
  });
});
