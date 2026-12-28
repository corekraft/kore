import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  depsFor,
  jwt,
  text,
} from "./openbao-local-login-proof.fixtures.js";

describe("LocalLoginProof: the login token", () => {
  test("gives the login token to bao on standard input, with no newline, and no argument of bao holds it", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const logins = calls.filter((call) =>
      text(call).includes("auth/bootstrap/login"),
    );
    expect(logins.length).toBeGreaterThan(0);
    for (const login of logins) {
      expect(login.input).toBe(jwt);
      expect(login.args.some((arg) => arg.includes(jwt))).toBe(false);
      expect(text(login)).toContain("jwt=-");
    }
  });
});

describe("LocalLoginProof: the login answer", () => {
  test("states a refusal only when OpenBao answers permission denied, and keeps that answer", async () => {
    const { runner } = cluster({
      loginFailure: {
        stderr: "Error making API request.\n\n* permission denied",
        code: 2,
      },
    });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /was refused: \* permission denied/,
    );
  });

  test("does not call a failed exec a refused login, and names its error", async () => {
    const { runner } = cluster({
      loginFailure: { stderr: "error: container not found", code: 1 },
    });
    const { deps } = depsFor(runner);

    const error = await new LocalLoginProof(deps)
      .run()
      .catch((failure: unknown) => failure);

    expect(String(error)).toContain(
      "bao write login failed with exit code 1: error: container not found",
    );
    expect(String(error)).not.toContain("was refused");
  });

  test("does not call a sealed server a refused login, and names the sealed answer", async () => {
    const { runner } = cluster({
      loginFailure: { stderr: "Vault is sealed", code: 2 },
    });
    const { deps } = depsFor(runner);

    const error = await new LocalLoginProof(deps)
      .run()
      .catch((failure: unknown) => failure);

    expect(String(error)).toContain("Vault is sealed");
    expect(String(error)).not.toContain("was refused");
  });

  test("states the mount and the account removed when a login without a token is refused with permission denied", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 6 remove-login-mount: mount bootstrap removed; a login is refused; service account openbao-bootstrap removed",
    );
  });

  test("does not state the mount removed when the login after removal fails for another reason", async () => {
    const { runner } = cluster({ refusalAfterRemoval: "Vault is sealed" });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      "bao write login failed with exit code 2: Vault is sealed",
    );
  });
});
