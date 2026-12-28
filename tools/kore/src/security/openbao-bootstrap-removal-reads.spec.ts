import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  deniedMessage,
  networkMessage,
  repository,
  runnerWith,
  serverErrorMessage,
} from "./openbao-bootstrap-removal-fixtures.js";

const recoveryRunbook =
  "docs/domains/secrets/runbooks/set-up-openbao-after-the-bootstrap-policy-expires.md";

describe("removeOpenBaoBootstrapLogin reads", () => {
  test("a sealed store when the seal is read after the disable ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({
      seal_code: "2",
      seal_message: "Vault is sealed",
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/not a proof.*Vault is sealed/);
  });

  test("a network fault when the seal is read after the disable ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({
      seal_code: "1",
      seal_message: networkMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/not a proof.*connection refused/);
  });

  test("the old token answered other than 403 ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({
      old_code: "2",
      old_message: serverErrorMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/not a proof.*Code: 500/);
  });

  test("names the recovery share way and the runbook when the mount is denied after the policy ended", async () => {
    const { runner } = runnerWith({
      mount_code: "2",
      mount_message: deniedMessage,
    });

    const failure = removeOpenBaoBootstrapLogin(
      repository("kore-nonprod"),
      runner,
    );

    await expect(failure).rejects.toThrow(/recovery share/);
    await expect(failure).rejects.toThrow(recoveryRunbook);
  });

  test("refuses to report success while the account still exists", async () => {
    const { runner } = runnerWith({}, { accountPresent: true });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/account openbao-bootstrap still exists/);
  });
});
