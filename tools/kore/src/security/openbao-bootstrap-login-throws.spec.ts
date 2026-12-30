import { describe, expect, test } from "vitest";
import {
  clusterWith,
  openBaoRepository,
} from "./openbao-bootstrap-login-fixtures.js";
import { closeBootstrapLogin } from "./openbao-bootstrap-login.js";

describe("the OpenBao bootstrap login close, when a step throws", () => {
  test("the exec throws: close is not proved with the cause, and no account stays", async () => {
    const { runner, state } = clusterWith({ execFails: true });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/pod does not exist/);
    expect(state.accountPresent).toBe(false);
  });

  test("the account exists from open, and the first exec throws: close is not proved, and no account stays", async () => {
    const { runner, state } = clusterWith({
      accountPresent: true,
      execFails: true,
    });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(state.accountPresent).toBe(false);
  });

  test("the ordinary login throws after the login gets 403: close is not proved, and no account stays", async () => {
    const { runner, state } = clusterWith({
      mountPresent: false,
      ordinaryFailsAfter: 1,
    });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/ordinary login/);
    expect(state.accountPresent).toBe(false);
  });
});
