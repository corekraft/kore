import { describe, expect, test, vi } from "vitest";
import { ProofCalls } from "./openbao-local-login-calls.js";
import {
  BootstrapStage,
  bootstrapLogin,
} from "./openbao-local-login-bootstrap.js";
import { StateGuard } from "./openbao-local-login-guard.js";
import {
  cluster,
  depsFor,
  ran,
  share,
  token,
  type Scenario,
} from "./openbao-local-login-proof.fixtures.js";

vi.mock("./openbao-local-login-reported-name.js", () => ({
  refuseOtherCluster: vi.fn(async () => undefined),
}));

function stageWith(scenario: Scenario = {}, apply = true) {
  const fake = cluster(scenario);
  const { deps } = depsFor(fake.runner, { apply });
  const calls = new ProofCalls(fake.runner);
  const guard = new StateGuard(
    calls,
    deps.root,
    deps.stateDirectory,
    deps.files,
  );
  return { ...fake, stage: new BootstrapStage(calls, deps, guard) };
}

describe("bootstrapLogin", () => {
  test("gives the token of an accepted login", async () => {
    const { runner } = cluster({ accountStands: true });

    const login = await bootstrapLogin(new ProofCalls(runner));

    expect(login).toEqual({ accepted: true, token, seconds: 900 });
  });

  test("gives the refusal with its reason when the server refuses the login", async () => {
    const { runner } = cluster({
      accountStands: true,
      loginFailure: { stderr: "permission denied", code: 2 },
    });

    const login = await bootstrapLogin(new ProofCalls(runner));

    expect(login.accepted).toBe(false);
  });
});

describe("BootstrapStage.login", () => {
  test("logs in as the bootstrap account, and holds the token for the stack", async () => {
    const { stage } = stageWith();

    const summary = await stage.login();

    expect(summary).toBe(
      "service account openbao-bootstrap made; logged in as openbao-bootstrap; token of 900 s",
    );
    expect(stage.heldValues()).toEqual([token]);
    expect(stage.accountOpen).toBe(true);
  });

  test("refuses a login that the server refuses, and names the reason", async () => {
    const { stage } = stageWith({
      loginFailure: { stderr: "permission denied", code: 2 },
    });

    await expect(stage.login()).rejects.toThrow(/was refused/);
  });
});

describe("BootstrapStage.recovery", () => {
  test("makes the recovery shares, holds them in memory, and counts them", async () => {
    const { stage } = stageWith();
    await stage.login();

    const summary = await stage.recovery();

    expect(summary).toBe(
      "5 recovery shares made; held in memory for this run only, never written",
    );
    expect(stage.heldValues()).toContain(`${share}-1`);
    expect(stage.heldValues()).toHaveLength(6);
  });

  test("clears the shares it holds, and keeps the token", async () => {
    const { stage } = stageWith();
    await stage.login();
    await stage.recovery();

    stage.clearShares();

    expect(stage.heldValues()).toEqual([token]);
  });
});

describe("BootstrapStage.stack", () => {
  test("applies the stack, when apply is set, and leaves no plan-only mode", async () => {
    const { stage, calls } = stageWith({}, true);
    await stage.login();

    const summary = await stage.stack();

    expect(summary).toBe("applied 1 changes; the second plan is empty");
    expect(stage.planOnly).toBe(false);
    expect(ran(calls, " apply ")).toBe(true);
  });

  test("stays in plan-only mode and applies nothing when apply is not set", async () => {
    const { stage, calls } = stageWith({}, false);
    await stage.login();

    const summary = await stage.stack();

    expect(summary).toBe("planned 1 changes; nothing is applied");
    expect(stage.planOnly).toBe(true);
    expect(ran(calls, " apply ")).toBe(false);
  });
});

describe("BootstrapStage.removeLogin", () => {
  test("removes the login mount, refuses the login after it, and removes the account", async () => {
    const { stage, calls } = stageWith();
    await stage.login();

    const summary = await stage.removeLogin();

    expect(summary).toBe(
      "mount bootstrap removed; a login is refused; service account openbao-bootstrap removed",
    );
    expect(ran(calls, "auth disable bootstrap")).toBe(true);
    expect(stage.mountGone).toBe(true);
    expect(stage.accountOpen).toBe(false);
  });

  test("gives an error, not a removal, when the login after the removal answers the service account refusal", async () => {
    const { stage } = stageWith({
      refusalAfterRemoval:
        "Error writing data to auth/bootstrap/login: Error making API request. * service account name not authorized",
    });
    await stage.login();

    await expect(stage.removeLogin()).rejects.toThrow(
      /bao write login failed with exit code 2: .*service account name not authorized/,
    );
  });
});
