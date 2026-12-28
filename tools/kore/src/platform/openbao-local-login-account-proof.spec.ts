import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  depsFor,
  isHelmUpgrade,
  ran,
  text,
} from "./openbao-local-login-proof.fixtures.js";

describe("LocalLoginProof: the login account", () => {
  test("makes the login account in the proof namespace after the install and before the first login", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const installAt = calls.findIndex(isHelmUpgrade);
    const makeAt = calls.findIndex((call) =>
      text(call).includes(
        "create serviceaccount openbao-bootstrap --namespace openbao",
      ),
    );
    const loginAt = calls.findIndex((call) =>
      text(call).includes("create token"),
    );
    expect(makeAt).toBeGreaterThan(installAt);
    expect(makeAt).toBeLessThan(loginAt);
  });

  test("names the account it made in the line of step 3", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 3 login-as-bootstrap: service account openbao-bootstrap made; logged in as openbao-bootstrap; token of 900 s",
    );
  });

  test("removes the login account in step 6, after the mount is removed and after the refused login", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const disableAt = calls.findIndex((call) =>
      text(call).includes("auth disable bootstrap"),
    );
    const logins = calls.flatMap((call, index) =>
      text(call).includes("auth/bootstrap/login") ? [index] : [],
    );
    const removeAt = calls.findIndex((call) =>
      text(call).includes("delete serviceaccount openbao-bootstrap"),
    );
    expect(disableAt).toBeGreaterThanOrEqual(0);
    expect(Math.max(...logins)).toBeGreaterThan(disableAt);
    expect(removeAt).toBeGreaterThan(Math.max(...logins));
    expect(lines).toContain(
      "step 6 remove-login-mount: mount bootstrap removed; a login is refused; service account openbao-bootstrap removed",
    );
  });

  test("fails step 6 when the account cannot be removed, and does not print it removed", async () => {
    const { runner } = cluster({
      failingCommands: [{ part: "delete serviceaccount", stderr: "forbidden" }],
    });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(/forbidden/);
    expect(lines).toContain(
      "step 6 remove-login-mount: failed, kubectl delete serviceaccount failed with exit code 1: forbidden. Remove the account by hand with kubectl --context k3d-kore-local --namespace openbao delete serviceaccount openbao-bootstrap.",
    );
    expect(lines.some((line) => line.includes("removed; a login"))).toBe(false);
  });
});

describe("LocalLoginProof: no login account is left behind", () => {
  test("leaves no login account after a run that fails at the login, and removes the namespace", async () => {
    const fake = cluster({
      loginFailure: { stderr: "Vault is sealed", code: 2 },
    });
    const { deps } = depsFor(fake.runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /Vault is sealed/,
    );
    expect(ran(fake.calls, "create serviceaccount openbao-bootstrap")).toBe(
      true,
    );
    expect(ran(fake.calls, "delete namespace openbao")).toBe(true);
    expect(fake.accountExists()).toBe(false);
  });

  test("leaves no login account after a plan-only run", async () => {
    const fake = cluster();
    const { deps } = depsFor(fake.runner, { apply: false });

    const outcome = await new LocalLoginProof(deps).run();

    expect(outcome).toBe("planned");
    expect(ran(fake.calls, "create serviceaccount openbao-bootstrap")).toBe(
      true,
    );
    expect(fake.accountExists()).toBe(false);
  });

  test("leaves no login account after a complete run", async () => {
    const fake = cluster();
    const { deps } = depsFor(fake.runner);

    await new LocalLoginProof(deps).run();

    expect(ran(fake.calls, "delete serviceaccount openbao-bootstrap")).toBe(
      true,
    );
    expect(fake.accountExists()).toBe(false);
  });

  test("leaves no login account when its removal fails, because the way back removes the namespace", async () => {
    const fake = cluster({
      failingCommands: [{ part: "delete serviceaccount", stderr: "forbidden" }],
    });
    const { deps } = depsFor(fake.runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(/forbidden/);
    expect(ran(fake.calls, "delete namespace openbao")).toBe(true);
    expect(fake.accountExists()).toBe(false);
  });
});
