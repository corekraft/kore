import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  networkMessage,
  refusedMessage,
  repository,
  runnerWith,
} from "./openbao-bootstrap-removal-fixtures.js";

const recoveryRunbook =
  "docs/domains/secrets/runbooks/set-up-openbao-after-the-bootstrap-policy-expires.md";

describe("removeOpenBaoBootstrapLogin with a first login answered 403", () => {
  test("is not red and does not say removed, when the ordinary login works, and names both readings", async () => {
    const { runner, run } = runnerWith({
      login_code: "2",
      login_message: refusedMessage,
      ordinary_code: "0",
    });

    const outcome = await removeOpenBaoBootstrapLogin(
      repository("kore-nonprod"),
      runner,
    );

    expect(outcome.status).toBe("not-removed-by-this-run");
    expect(outcome.message).toMatch(
      /an earlier run may have removed the mount, or the login does not work/i,
    );
    expect(outcome.message).toMatch(/cannot tell which/);
    expect(outcome.message).not.toMatch(/has been removed|is removed/);
    expect(
      run.mock.calls.some(([, args]) =>
        String(args.at(-1) ?? "").includes("role=kore-credential-provider"),
      ),
    ).toBe(true);
  });

  test("ends red and names the next step, when the ordinary login fails", async () => {
    const { runner } = runnerWith({
      login_code: "2",
      login_message: refusedMessage,
      ordinary_code: "2",
      ordinary_message: refusedMessage,
    });

    const failure = removeOpenBaoBootstrapLogin(
      repository("kore-nonprod"),
      runner,
    );

    await expect(failure).rejects.toThrow(/ordinary login/);
    await expect(failure).rejects.toThrow(recoveryRunbook);
  });

  test("a first login with a network fault ends red, because it is not a 403", async () => {
    const { runner } = runnerWith({
      login_code: "1",
      login_message: networkMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("kore-nonprod"), runner),
    ).rejects.toThrow(/not a proof.*connection refused/);
  });
});
