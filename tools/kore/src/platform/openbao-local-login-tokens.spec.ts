import { describe, expect, test } from "vitest";
import { holdsSecret, replaceTokens } from "./openbao-local-login-tokens.js";

const token = ["hvs", "token", "secret"].join(".");
const jwt = ["eyJhbGciOiJSUzI1NiJ9", "payload", "signature"].join(".");

describe("holdsSecret", () => {
  test("finds a held value that the text holds, in any position", () => {
    expect(holdsSecret(`{"note":"${token}"}`, [token])).toBe(true);
  });

  test("finds an OpenBao token by its shape, when no value is held", () => {
    expect(holdsSecret(`{"note":"${token}"}`, [])).toBe(true);
  });

  test("finds a JSON web token by its shape", () => {
    expect(holdsSecret(`{"note":"${jwt}"}`, [])).toBe(true);
  });

  test("does not take an address or a cluster name for a secret", () => {
    expect(
      holdsSecret(
        '{"address":"https://127.0.0.1:18200","cluster_name":"kore-local"}',
        [],
      ),
    ).toBe(false);
  });

  test("ignores an empty held value, which every text would hold", () => {
    expect(holdsSecret('{"resource_changes":[]}', [""])).toBe(false);
  });
});

describe("replaceTokens", () => {
  test("replaces each token of the text with the replacement it is given", () => {
    expect(replaceTokens(`use ${token} now`, "<token>")).toBe(
      "use <token> now",
    );
  });
});
