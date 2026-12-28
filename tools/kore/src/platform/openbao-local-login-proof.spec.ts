import { describe, expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  LocalLoginProof,
  type ProofDeps,
} from "./openbao-local-login-proof.js";

type Options = Parameters<Runner["run"]>[2];

interface Call {
  command: string;
  args: readonly string[];
  input?: string | undefined;
  options?: Options | undefined;
}

interface Scenario {
  context?: string;
  namespaceExists?: boolean;
  helmFails?: boolean;
  planDeletes?: boolean;
  leaseSeconds?: number;
  sealedForever?: boolean;
}

type Answer = (call: Call) => RunResult | Promise<RunResult>;
type Rule = [matches: (call: Call) => boolean, answer: Answer];

const jwt = "jwt-value-secret";
const token = ["hvs", "token", "secret"].join(".");
const share = "share-secret";
const localContext = "k3d-kore-local";

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const fail = (stderr: string, code = 1): RunResult => ({
  stdout: "",
  stderr,
  code,
});
const text = (call: Call): string => [call.command, ...call.args].join(" ");
const includes =
  (part: string) =>
  (call: Call): boolean =>
    text(call).includes(part);
const tofu =
  (flag: string) =>
  (call: Call): boolean =>
    call.command === "tofu" && call.args.includes(flag);

function planJson(deletes: boolean): string {
  const actions = deletes ? ["delete", "create"] : ["create"];
  return JSON.stringify({
    resource_changes: [{ address: "vault_mount.secret", change: { actions } }],
  });
}

function forwardUntilAbort(options: Options): Promise<RunResult> {
  return new Promise((resolve) => {
    options?.signal?.addEventListener("abort", () => resolve(fail("", 130)));
  });
}

function setupRules(scenario: Scenario, state: { removed: boolean }): Rule[] {
  return [
    [
      includes("config current-context"),
      () => ok(`${scenario.context ?? localContext}\n`),
    ],
    [
      includes("get namespace openbao"),
      () => ok(scenario.namespaceExists ? "namespace/openbao\n" : ""),
    ],
    [
      (call) => call.command === "helm" && call.args.includes("upgrade"),
      () =>
        scenario.helmFails ? fail("the chart could not be rendered") : ok(),
    ],
    [includes("test -s /openbao/audit"), () => ok("12\n")],
    [includes("create token"), () => ok(`${jwt}\n`)],
    [
      includes("auth/bootstrap/login"),
      () =>
        state.removed
          ? fail("no handler for route", 2)
          : ok(
              JSON.stringify({
                auth: {
                  client_token: token,
                  lease_duration: scenario.leaseSeconds ?? 900,
                },
              }),
            ),
    ],
    [includes("kube-root-ca.crt"), () => ok("ca-public-pem")],
    [includes("port-forward"), (call) => forwardUntilAbort(call.options)],
    [tofu("show"), () => ok(planJson(scenario.planDeletes ?? false))],
    [tofu("-detailed-exitcode"), () => ok()],
    [tofu("apply"), () => ok()],
    [
      includes("sys/rotate/recovery/init"),
      () =>
        ok(
          JSON.stringify({
            keys_base64: [1, 2, 3, 4, 5].map((n) => `${share}-${n}`),
          }),
        ),
    ],
    [
      includes("auth disable bootstrap"),
      () => {
        state.removed = true;
        return ok();
      },
    ],
    [
      includes("bao status"),
      () => ok(JSON.stringify({ sealed: scenario.sealedForever ?? false })),
    ],
    [includes("get pvc"), () => ok("Bound")],
    [includes("/openbao/data"), () => ok("3\n")],
  ];
}

interface Cluster {
  runner: Runner;
  calls: Call[];
}

function cluster(scenario: Scenario = {}): Cluster {
  const calls: Call[] = [];
  const rules = setupRules(scenario, { removed: false });
  const runner = {
    run: vi.fn(
      async (command: string, args: readonly string[], options?: Options) => {
        const call: Call = { command, args, input: options?.input, options };
        calls.push(call);
        const rule = rules.find(([matches]) => matches(call));
        return rule ? rule[1](call) : ok();
      },
    ),
  } as unknown as Runner;
  return { runner, calls };
}

function depsFor(
  runner: Runner,
  overrides: Partial<ProofDeps> = {},
): { deps: ProofDeps; lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    deps: {
      runner,
      root: "/repo",
      workdir: "/work/proof",
      apply: true,
      print: (line) => lines.push(line),
      prepare: vi.fn(async () => undefined),
      sleep: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      waitForPort: vi.fn(async () => undefined),
      ...overrides,
    },
  };
}

function ran(calls: Call[], part: string): boolean {
  return calls.some((call) => text(call).includes(part));
}

describe("LocalLoginProof", () => {
  test("refuses a context other than k3d-kore-local before any step runs", async () => {
    const { runner, calls } = cluster({ context: "k3d-other-cluster" });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /runs only on the context k3d-kore-local/,
    );
    expect(calls.map(text)).toEqual(["kubectl config current-context"]);
    expect(lines).toEqual([]);
  });

  test("refuses a cluster whose openbao namespace exists, so it removes nothing it did not make", async () => {
    const { runner, calls } = cluster({ namespaceExists: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /namespace openbao already exists/,
    );
    expect(ran(calls, "helm")).toBe(false);
    expect(ran(calls, "delete namespace")).toBe(false);
  });

  test("prints one line per step, named and in order", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const steps = lines.filter((line) => line.startsWith("step "));
    expect(steps.map((line) => line.split(":")[0])).toEqual([
      "step 1 install-openbao",
      "step 2 login-as-bootstrap",
      "step 3 apply-vault-stack",
      "step 4 recovery-shares",
      "step 5 remove-login-mount",
      "step 6 restart-openbao",
      "step 7 way-back",
    ]);
  });

  test("prints no token, share, key or address", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const printed = lines.join("\n");
    for (const secret of [jwt, token, share, "127.0.0.1", "18200"]) {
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

describe("LocalLoginProof: the steps", () => {
  test("counts the recovery shares and keeps none", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 4 recovery-shares: 5 recovery shares made; none kept",
    );
  });

  test("stops at the plan without --apply and still removes what it made", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner, { apply: false });

    const outcome = await new LocalLoginProof(deps).run();

    expect(outcome).toBe("planned");
    expect(ran(calls, "apply")).toBe(false);
    expect(lines.some((line) => line.startsWith("step 4 "))).toBe(false);
    expect(ran(calls, "helm uninstall")).toBe(true);
    expect(ran(calls, "delete namespace openbao")).toBe(true);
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

  test("removes a partial install after a failed install, and names the command that failed", async () => {
    const { runner, calls } = cluster({ helmFails: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /helm upgrade failed/,
    );
    expect(ran(calls, "helm uninstall")).toBe(true);
    expect(ran(calls, "delete namespace openbao")).toBe(true);
    expect(deps.remove).toHaveBeenCalledWith("/work/proof");
  });

  test("fails when the server stays sealed after its pod is deleted", async () => {
    const { runner } = cluster({ sealedForever: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /stayed sealed after its pod was deleted/,
    );
    expect(deps.sleep).toHaveBeenCalledTimes(29);
  });

  test("stops the port forward when step 3 ends", async () => {
    const { runner, calls } = cluster();
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    const forward = calls.find((call) => call.args.includes("port-forward"));
    expect(forward?.options?.signal?.aborted).toBe(true);
  });
});
