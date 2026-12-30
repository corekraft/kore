import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  commit,
  depsFor,
  isHelmUpgrade,
  isSealMake,
  isSealRemove,
  jwt,
  ran,
  share,
  text,
  token,
} from "./openbao-local-login-proof.fixtures.js";

describe("LocalLoginProof", () => {
  test("names the commit it runs on in the first line it prints", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines[0]).toBe(`The proof runs on commit ${commit}.`);
  });

  test("refuses a context other than k3d-kore-local before any step runs", async () => {
    const { runner, calls } = cluster({ context: "k3d-other-cluster" });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /runs only on the context k3d-kore-local/,
    );
    expect(calls.map(text)).toEqual([
      "git rev-parse HEAD",
      "kubectl config current-context",
    ]);
    expect(lines).toEqual([`The proof runs on commit ${commit}.`]);
  });

  test("refuses a cluster whose openbao namespace exists, before it writes a key or installs", async () => {
    const { runner, calls } = cluster({ namespaceExists: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /namespace openbao already exists/,
    );
    expect(ran(calls, "docker")).toBe(false);
    expect(ran(calls, "helm")).toBe(false);
    expect(ran(calls, "delete namespace")).toBe(false);
  });

  test("prints one line per step, named and in order", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const steps = lines.filter((line) => line.startsWith("step "));
    expect([...new Set(steps.map((line) => line.split(":")[0]))]).toEqual([
      "step 1 make-seal-key",
      "step 2 install-openbao",
      "step 3 login-as-bootstrap",
      "step 4 apply-vault-stack",
      "step 5 recovery-shares",
      "step 6 remove-login-mount",
      "step 7 restart-openbao",
      "step 8 way-back",
    ]);
  });

  test("prints no token, share, or key", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const printed = lines.join("\n");
    for (const secret of [jwt, token, share]) {
      expect(printed).not.toContain(secret);
    }
  });

  test("keeps the login token and its token request out of every argument list", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    for (const call of calls) {
      expect(text(call)).not.toContain(token);
      expect(text(call)).not.toContain(jwt);
    }
    expect(calls.some((call) => call.input?.includes(jwt))).toBe(true);
  });
});

describe("LocalLoginProof: the stop after the first login", () => {
  test("stops after the first login when told to, and applies nothing and removes no login mount", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner, { stopAfterLogin: true });

    const outcome = await new LocalLoginProof(deps).run();

    expect(outcome).toBe("logged-in");
    expect(
      lines.some((line) => line.startsWith("step 3 login-as-bootstrap")),
    ).toBe(true);
    expect(lines.some((line) => line.startsWith("step 4 "))).toBe(false);
    expect(ran(calls, " apply ")).toBe(false);
    expect(ran(calls, "auth disable bootstrap")).toBe(false);
  });
});

describe("LocalLoginProof: the values files", () => {
  test("installs the five values files of the release, in the release order", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const install = calls.find(isHelmUpgrade);
    const values = (install?.args ?? []).flatMap((arg, index, args) =>
      args[index - 1] === "--values" ? [arg] : [],
    );
    expect(values).toEqual([
      "/repo/infra/environments/common/values/openbao.yaml",
      "/repo/infra/environments/common/values/openbao-auth-delegator.yaml",
      "/repo/infra/environments/common/values/openbao-memory-seal.yaml",
      "/repo/infra/environments/local/values/openbao-server-config.yaml",
      "/repo/infra/environments/local/values/openbao-operator-login.yaml",
    ]);
  });
});

describe("LocalLoginProof: the seal key", () => {
  test("makes the seal key on the node before the install, and makes no Kubernetes Secret", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const makeAt = calls.findIndex(isSealMake);
    const installAt = calls.findIndex(isHelmUpgrade);
    expect(makeAt).toBeGreaterThanOrEqual(0);
    expect(makeAt).toBeLessThan(installAt);
    expect(
      calls.some(
        (call) => call.command === "kubectl" && call.args.includes("secret"),
      ),
    ).toBe(false);
  });

  test("does not remove a seal key that it did not make, and refuses the run", async () => {
    const { runner, calls } = cluster({ sealKeyExists: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /already exists on k3d-kore-local-server-0/,
    );
    expect(calls.some(isSealRemove)).toBe(false);
    expect(ran(calls, "helm")).toBe(false);
  });
});

describe("LocalLoginProof: the steps", () => {
  test("counts the recovery shares and holds them in memory only", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 5 recovery-shares: 5 recovery shares made; held in memory for this run only, never written",
    );
  });

  test("names the audit device file when the install step checks the audit log", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 2 install-openbao: installed; audit device file on, 12 lines written",
    );
  });

  test("stops at the plan without --apply, and keeps its state directory", async () => {
    const { runner, calls } = cluster();
    const { deps, lines, files } = depsFor(runner, { apply: false });

    const outcome = await new LocalLoginProof(deps).run();

    expect(outcome).toBe("planned");
    expect(ran(calls, "apply")).toBe(false);
    expect(lines.some((line) => line.startsWith("step 5 "))).toBe(false);
    expect(files.removed).toEqual([]);
    expect(ran(calls, "helm uninstall")).toBe(false);
  });

  test("refuses a plan that deletes or replaces an object before any apply", async () => {
    const { runner, calls } = cluster({ planDeletes: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /deletes or replaces 1 object/,
    );
    expect(ran(calls, "apply")).toBe(false);
  });

  test("refuses a login token that lasts longer than 900 seconds", async () => {
    const { runner } = cluster({ leaseSeconds: 3600 });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /lasts 3600 s, not 900 s/,
    );
  });

  test("fails when the server stays sealed after its pod is deleted, and names the seal key file on the node", async () => {
    const { runner } = cluster({ sealedForever: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /stayed sealed after its pod was deleted.*static-seal\.key on k3d-kore-local-server-0/s,
    );
    expect(deps.sleep).toHaveBeenCalledTimes(29);
  });

  test("stops the port forward when step 4 ends", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const forward = calls.find((call) => call.args.includes("port-forward"));
    expect(forward?.options?.signal?.aborted).toBe(true);
  });
});

describe("LocalLoginProof: the reported cluster name before apply", () => {
  test("stops the proof run before apply when the OpenBao reports the wrong cluster name", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner, {
      reportedName: async () => "kore-nonprod",
    });

    const error = await new LocalLoginProof(deps).run().then(
      () => undefined,
      (caught: unknown) => caught as Error,
    );

    expect(error?.message).toBe(
      'The run wrote nothing. The OpenBao at vault_address http://127.0.0.1:18200 reports the cluster name "kore-nonprod", and expected_cluster_name is "kore-local". Set vault_address to the OpenBao of the cluster "kore-local", clear the VAULT_ connection variables, then run the chain again.',
    );
    expect(lines).toContain(
      "reported_cluster_name=kore-nonprod from vault_address=http://127.0.0.1:18200",
    );
    expect(ran(calls, " apply ")).toBe(false);
  });
});
