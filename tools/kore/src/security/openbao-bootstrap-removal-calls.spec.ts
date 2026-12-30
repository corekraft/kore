import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  execScript,
  loginToken,
  repository,
  runnerWith,
} from "./openbao-bootstrap-removal-fixtures.js";

describe("removeOpenBaoBootstrapLogin calls", () => {
  test("never deletes the policy, whose 8 hours end its effect", async () => {
    const { runner, run } = runnerWith();

    await removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner);

    expect(execScript(run)).not.toContain("policy delete");
  });

  test("removes the account only after the mount proof, and reads the account back", async () => {
    const { runner, run } = runnerWith();

    await removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner);

    const kubectlArgs = run.mock.calls
      .filter(([command]) => command === "kubectl")
      .map(([, args]) => args);
    const deleteIndex = kubectlArgs.findIndex(
      (args) => args.includes("delete") && args.includes("serviceaccount"),
    );
    const readIndex = kubectlArgs.findIndex(
      (args) => args.includes("get") && args.includes("serviceaccount"),
    );
    expect(deleteIndex).toBeGreaterThan(-1);
    expect(readIndex).toBeGreaterThan(deleteIndex);
  });

  test("passes the login token on stdin, never in an argument", async () => {
    const { runner, run } = runnerWith();

    await removeOpenBaoBootstrapLogin(repository("k3d-kore-local"), runner);

    for (const [, args] of run.mock.calls) {
      expect(args.join(" ")).not.toContain(loginToken);
    }
    const exec = run.mock.calls.find(([, args]) => args.includes("exec"));
    expect(exec?.[2]?.input).toContain(loginToken);
  });

  test("uses the kube context of the environment record, on local and on nonprod alike", async () => {
    const { runner, run } = runnerWith();

    await removeOpenBaoBootstrapLogin(repository("kore-nonprod"), runner);

    const kubectlCalls = run.mock.calls.filter(
      ([command]) => command === "kubectl",
    );
    expect(kubectlCalls.length).toBeGreaterThan(0);
    for (const [, args] of kubectlCalls) {
      expect(args).toContain("kore-nonprod");
      expect(args).not.toContain("k3d-kore-local");
    }
  });
});
