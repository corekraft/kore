import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  networkMessage,
  refusedMessage,
  repository,
  runnerWith,
  serverErrorMessage,
} from "./openbao-bootstrap-removal-fixtures.js";

describe("removeOpenBaoBootstrapLogin refusals", () => {
  test("refuses an environment with no kube context, before any command runs", async () => {
    const { runner, run } = runnerWith();

    await expect(
      removeOpenBaoBootstrapLogin(repository(undefined), runner),
    ).rejects.toThrow(/needs a kube context/);
    expect(run).not.toHaveBeenCalled();
  });

  test("refuses to report success while the second login still works", async () => {
    const { runner } = runnerWith({ second_code: "0" });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/still works after the mount was disabled/);
  });

  test("refuses to report success while the old token still works after the disable", async () => {
    const { runner } = runnerWith({ old_code: "0", old_message: "" });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/old token still works after the disable/);
  });

  test("refuses to start the removal when the old token cannot read the sanitized state before the disable", async () => {
    const { runner } = runnerWith({
      before_code: "2",
      before_message: refusedMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/before the disable is not a proof/);
  });

  test("no answer to the second login ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({ second_code: "", second_message: "" });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/no answer.*not a proof/);
  });

  test("a second login answered other than 403 ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({
      second_code: "2",
      second_message: serverErrorMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/not a proof.*Code: 500/);
  });

  test("a network fault at the second login ends red, because it is not a proof", async () => {
    const { runner } = runnerWith({
      second_code: "2",
      second_message: networkMessage,
    });

    await expect(
      removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner),
    ).rejects.toThrow(/not a proof.*connection refused/);
  });
});
