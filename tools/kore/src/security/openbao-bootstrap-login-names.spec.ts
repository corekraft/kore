import { describe, expect, test } from "vitest";
import {
  clusterWith,
  openBaoRepository,
} from "./openbao-bootstrap-login-fixtures.js";
import {
  closeBootstrapLogin,
  openBootstrapLogin,
} from "./openbao-bootstrap-login.js";

const lastRole = "auth/kubernetes/role/secrets-api-lanes--nonprod";
const oneOfPolicies = "sys/policies/acl/kore-suborgs";

describe("the OpenBao bootstrap login close, before the disable", () => {
  test("only the last role is missing: close pauses, names it, and disables nothing", async () => {
    const { runner, state } = clusterWith({ missingPaths: [lastRole] });
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const outcome = await closeBootstrapLogin(repository, runner);

    expect(outcome.result).toBe("paused");
    expect(outcome.message).toContain(lastRole);
    expect(state.mountPresent).toBe(true);
    expect(state.accountPresent).toBe(false);
  });

  test("a role is missing, then repaired: the next close removes the mount", async () => {
    const { runner, state } = clusterWith({ missingPaths: [lastRole] });
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);
    expect((await closeBootstrapLogin(repository, runner)).result).toBe(
      "paused",
    );

    state.missingPaths = [];
    const closed = await closeBootstrapLogin(repository, runner);

    expect(closed.result).toBe("removed");
    expect(state.mountPresent).toBe(false);
  });

  test("a policy is missing: close pauses, names it, and disables nothing", async () => {
    const { runner, state } = clusterWith({ missingPaths: [oneOfPolicies] });
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const outcome = await closeBootstrapLogin(repository, runner);

    expect(outcome.result).toBe("paused");
    expect(outcome.message).toContain(oneOfPolicies);
    expect(state.mountPresent).toBe(true);
  });
});
