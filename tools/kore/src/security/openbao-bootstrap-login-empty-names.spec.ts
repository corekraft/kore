import { describe, expect, test, vi } from "vitest";
import {
  clusterWith,
  openBaoRepository,
} from "./openbao-bootstrap-login-fixtures.js";
import { closeBootstrapLogin } from "./openbao-bootstrap-login.js";

vi.mock("./openbao-bootstrap-names.js", () => ({
  loginNamesOf: vi.fn(async () => ({ roles: [], policies: ["kore-suborgs"] })),
}));

describe("the OpenBao bootstrap login close with an empty list of names", () => {
  test("names no role: close is not proved, names what is empty, and disables nothing", async () => {
    const { runner, state } = clusterWith();

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/names no role/);
    expect(state.mountPresent).toBe(true);
    expect(state.accountPresent).toBe(false);
  });
});
