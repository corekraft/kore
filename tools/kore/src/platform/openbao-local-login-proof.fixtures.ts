import { vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import type { ProofDeps } from "./openbao-local-login-proof.js";
import {
  memoryFiles,
  type MemoryFiles,
} from "./openbao-local-login-files.fixtures.js";

export { memoryFiles, type MemoryFiles };

export type Options = Parameters<Runner["run"]>[2];

export interface Call {
  command: string;
  args: readonly string[];
  input?: string | undefined;
  options?: Options | undefined;
}

export interface Scenario {
  context?: string;
  namespaceExists?: boolean;
  sealKeyExists?: boolean;
  helmFails?: boolean;
  planDeletes?: boolean;
  planHoldsToken?: boolean;
  stateHoldsShare?: boolean;
  secondPlanNotEmpty?: boolean;
  accountStands?: boolean;
  leaseSeconds?: number;
  sealedForever?: boolean;
  loginFailure?: { stderr: string; code: number };
  refusalAfterRemoval?: string;
  claimedVolumes?: string[];
  failingCommands?: Array<{ part: string; stderr: string }>;
}

type Answer = (call: Call) => RunResult | Promise<RunResult>;
type Rule = [matches: (call: Call) => boolean, answer: Answer];

export const jwt = "jwt-value-secret";
export const token = ["hvs", "token", "secret"].join(".");
export const share = "share-secret";
export const commit = "519b43113fc970ecd8cd87ec5efe14502d57ae84";
const localContext = "k3d-kore-local";
const noAccount =
  'Error from server (NotFound): serviceaccounts "openbao-bootstrap" not found';
const alreadyExists =
  'Error from server (AlreadyExists): serviceaccounts "openbao-bootstrap" already exists';

export const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
export const fail = (stderr: string, code = 1): RunResult => ({
  stdout: "",
  stderr,
  code,
});
export const text = (call: Call): string =>
  [call.command, ...call.args].join(" ");
const includes =
  (part: string) =>
  (call: Call): boolean =>
    text(call).includes(part);
const tofu =
  (flag: string) =>
  (call: Call): boolean =>
    call.command === "tofu" && call.args.includes(flag);
export const isSealMake = (call: Call): boolean =>
  call.command === "docker" && text(call).includes("head -c 32");
export const isSealRemove = (call: Call): boolean =>
  call.command === "docker" && text(call).includes("rm -f");
export const isHelmUpgrade = (call: Call): boolean =>
  call.command === "helm" && call.args.includes("upgrade");

function planJson(deletes: boolean, note = ""): string {
  const actions = deletes ? ["delete", "create"] : ["create"];
  return JSON.stringify({
    resource_changes: [{ address: "vault_mount.secret", change: { actions } }],
    note,
  });
}

function forwardUntilAbort(options: Options): Promise<RunResult> {
  return new Promise((resolve) => {
    options?.signal?.addEventListener("abort", () => resolve(fail("", 130)));
  });
}

function loginAnswer(scenario: Scenario, removed: boolean): RunResult {
  if (removed) {
    return fail(scenario.refusalAfterRemoval ?? "permission denied", 2);
  }
  if (scenario.loginFailure !== undefined) {
    return fail(scenario.loginFailure.stderr, scenario.loginFailure.code);
  }
  return ok(
    JSON.stringify({
      auth: {
        client_token: token,
        lease_duration: scenario.leaseSeconds ?? 900,
      },
    }),
  );
}

function showText(scenario: Scenario, state: State, call: Call): string {
  const file = call.args.at(-1) ?? "";
  if (file.endsWith("second-plan.tfplan")) {
    return scenario.secondPlanNotEmpty === true
      ? planJson(false)
      : JSON.stringify({ resource_changes: [] });
  }
  if (scenario.planHoldsToken === true && file.endsWith("plan.tfplan")) {
    return planJson(scenario.planDeletes ?? false, token);
  }
  if (
    scenario.stateHoldsShare === true &&
    state.recovered &&
    file.endsWith("terraform.tfstate")
  ) {
    return planJson(false, `${share}-1`);
  }
  return planJson(scenario.planDeletes ?? false);
}

interface State {
  removed: boolean;
  account: boolean;
  recovered: boolean;
}

function accountRules(state: State): Rule[] {
  return [
    [
      includes("create serviceaccount openbao-bootstrap"),
      () => {
        if (state.account) {
          return fail(alreadyExists);
        }
        state.account = true;
        return ok("serviceaccount/openbao-bootstrap created\n");
      },
    ],
    [
      includes("create token"),
      () => (state.account ? ok(`${jwt}\n`) : fail(noAccount)),
    ],
    [
      includes("delete serviceaccount openbao-bootstrap"),
      () => {
        if (!state.account) {
          return fail(noAccount);
        }
        state.account = false;
        return ok('serviceaccount "openbao-bootstrap" deleted\n');
      },
    ],
  ];
}

function stackRules(scenario: Scenario, state: State): Rule[] {
  return [
    [tofu("show"), (call) => ok(showText(scenario, state, call))],
    [
      tofu("-detailed-exitcode"),
      () => (scenario.secondPlanNotEmpty === true ? fail("", 2) : ok()),
    ],
    [tofu("apply"), () => ok()],
    [
      includes("sys/rotate/recovery/init"),
      () => {
        state.recovered = true;
        return ok(
          JSON.stringify({
            data: {
              keys_base64: [1, 2, 3, 4, 5].map((n) => `${share}-${n}`),
            },
          }),
        );
      },
    ],
  ];
}

function setupRules(scenario: Scenario, state: State): Rule[] {
  const failing = (scenario.failingCommands ?? []).map(
    ({ part, stderr }): Rule => [includes(part), () => fail(stderr)],
  );
  return [
    ...failing,
    [(call) => call.command === "git", () => ok(`${commit}\n`)],
    [
      includes("config current-context"),
      () => ok(`${scenario.context ?? localContext}\n`),
    ],
    [
      includes("get namespace openbao"),
      () => ok(scenario.namespaceExists ? "namespace/openbao\n" : ""),
    ],
    [isSealMake, () => (scenario.sealKeyExists ? fail("", 3) : ok())],
    [isSealRemove, () => ok()],
    [
      isHelmUpgrade,
      () =>
        scenario.helmFails ? fail("the chart could not be rendered") : ok(),
    ],
    [includes("test -s /openbao/audit"), () => ok("12\n")],
    ...accountRules(state),
    [
      includes("auth/bootstrap/login"),
      () => loginAnswer(scenario, state.removed),
    ],
    [includes("kube-root-ca.crt"), () => ok("ca-public-pem")],
    [includes("port-forward"), (call) => forwardUntilAbort(call.options)],
    ...stackRules(scenario, state),
    [
      includes("auth disable bootstrap"),
      () => {
        state.removed = true;
        return ok();
      },
    ],
    ...storageRules(scenario),
  ];
}

function storageRules(scenario: Scenario): Rule[] {
  return [
    [
      includes("bao status"),
      () => ok(JSON.stringify({ sealed: scenario.sealedForever ?? false })),
    ],
    [includes("get pvc"), () => ok("Bound")],
    [
      includes("get persistentvolumeclaim"),
      () => ok((scenario.claimedVolumes ?? []).join("\n")),
    ],
    [includes("delete persistentvolume"), () => ok()],
    [includes("/openbao/data"), () => ok("3\n")],
  ];
}

export interface Cluster {
  runner: Runner;
  calls: Call[];
  accountExists: () => boolean;
}

export function cluster(scenario: Scenario = {}): Cluster {
  const calls: Call[] = [];
  const state: State = {
    removed: false,
    account: scenario.accountStands === true,
    recovered: false,
  };
  const rules = setupRules(scenario, state);
  const runner = {
    run: vi.fn(
      async (command: string, args: readonly string[], options?: Options) => {
        const call: Call = { command, args, input: options?.input, options };
        calls.push(call);
        const rule = rules.find(([matches]) => matches(call));
        const result = rule ? await rule[1](call) : ok();
        if (result.code !== 0) {
          throw new CommandError(command, args, result);
        }
        return result;
      },
    ),
  } as unknown as Runner;
  return { runner, calls, accountExists: () => state.account };
}

export function depsFor(
  runner: Runner,
  overrides: Partial<ProofDeps> = {},
  files: MemoryFiles = memoryFiles(),
): { deps: ProofDeps; lines: string[]; files: MemoryFiles } {
  const lines: string[] = [];
  return {
    lines,
    files,
    deps: {
      runner,
      root: "/repo",
      stateDirectory: "/work/proof",
      apply: true,
      files,
      print: (line) => lines.push(line),
      sleep: vi.fn(async () => undefined),
      waitForPort: vi.fn(async () => undefined),
      portListens: vi.fn(async () => false),
      reportedName: vi.fn(async () => "kore-local"),
      ...overrides,
    },
  };
}

export function ran(calls: Call[], part: string): boolean {
  return calls.some((call) => text(call).includes(part));
}
