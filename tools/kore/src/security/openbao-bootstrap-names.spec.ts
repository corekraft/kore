import { describe, expect, test } from "vitest";
import type { Environment } from "../config/index.js";
import { loginNamesOf } from "./openbao-bootstrap-names.js";
import { openBaoRepository } from "./openbao-bootstrap-login-fixtures.js";

describe("the OpenBao bootstrap login names", () => {
  test("reads the role names and the policy names that the operator login values of the environment name, and no bootstrap name", async () => {
    const repository = openBaoRepository("nonprod");

    const names = await loginNamesOf(repository.root, repository.environment);

    expect(names.roles).toContain("kore-credential-provider");
    expect(names.roles).toContain("secrets-api-lanes--nonprod");
    expect(names.policies).toContain("kore-suborgs");
    expect(names.roles).not.toContain("bootstrap");
    expect(names.policies).not.toContain("bootstrap");
  });

  test("refuses an environment whose openbao values name no operator login values, and names the file it needs", async () => {
    const environment = {
      name: "local",
      componentValues: {},
    } as unknown as Environment;

    await expect(loginNamesOf("/repo", environment)).rejects.toThrow(
      /openbao-operator-login\.yaml/,
    );
  });
});
