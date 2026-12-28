import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  operatorLoginPath,
  pathOfReadKey,
  readKeysOf,
  repoRoot,
} from "./openbao-bootstrap-removal-fixtures.js";

export const loginToken = "made-up-login-token-123";

const refusedMessage =
  "Error writing data to auth/bootstrap/login: Error making API request. Code: 403. Errors: * permission denied";

const deniedSanitizedMessage =
  "Error reading sys/config/state/sanitized: Error making API request. Code: 403. Errors: * permission denied";

export interface ClusterState {
  accountPresent: boolean;
  mountPresent: boolean;
  ordinaryOk: boolean;
  policyEnded: boolean;
  missingPaths: string[];
  execFails: boolean;
  ordinaryLogins: number;
  ordinaryFailsAfter?: number;
}

function ok(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function notFound(args: readonly string[]): CommandError {
  return new CommandError("kubectl", args, {
    stdout: "",
    stderr:
      'Error from server (NotFound): serviceaccounts "openbao-bootstrap" not found',
    code: 1,
  });
}

function ordinaryLines(state: ClusterState): string {
  const failsLater =
    state.ordinaryFailsAfter !== undefined &&
    state.ordinaryLogins > state.ordinaryFailsAfter;
  if (state.ordinaryOk && !failsLater) {
    return "ordinary_code=0\n";
  }
  return [
    "ordinary_code=2",
    'ordinary_message=Error writing data to auth/kubernetes/login: Code: 400. Errors: * invalid role name "kore-credential-provider"',
  ].join("\n");
}

function readLines(reads: string[], missing: string[]): string[] {
  return reads.map((key) => `${key}=${missing.includes(key) ? "2" : "0"}`);
}

function removalLines(state: ClusterState, script: string): string {
  if (!state.mountPresent) {
    return ["login_code=2", `login_message=${refusedMessage}`].join("\n");
  }
  if (state.policyEnded) {
    return [
      "login_code=0",
      "sanitized_code=2",
      `sanitized_message=${deniedSanitizedMessage}`,
    ].join("\n");
  }
  const reads = readKeysOf(script);
  const missing = reads.filter((key) =>
    state.missingPaths.includes(pathOfReadKey(key)),
  );
  if (missing.length > 0) {
    return [
      "login_code=0",
      "sanitized_code=0",
      ...readLines(reads, missing),
    ].join("\n");
  }
  state.mountPresent = false;
  return [
    "login_code=0",
    "sanitized_code=0",
    ...readLines(reads, []),
    "mount_code=0",
    "seal_code=0",
    "old_code=2",
    `old_message=${refusedMessage}`,
    "second_code=2",
    `second_message=${refusedMessage}`,
  ].join("\n");
}

export function clusterWith(initial: Partial<ClusterState> = {}) {
  const state: ClusterState = {
    accountPresent: false,
    mountPresent: true,
    ordinaryOk: true,
    policyEnded: false,
    missingPaths: [],
    execFails: false,
    ordinaryLogins: 0,
    ...initial,
  };
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    if (args.includes("serviceaccount") && args.includes("create")) {
      state.accountPresent = true;
      return ok("");
    }
    if (args.includes("serviceaccount") && args.includes("delete")) {
      state.accountPresent = false;
      return ok("");
    }
    if (args.includes("serviceaccount") && args.includes("get")) {
      return ok(
        state.accountPresent ? "serviceaccount/openbao-bootstrap\n" : "",
      );
    }
    if (args.includes("token")) {
      const account = args[args.indexOf("token") + 1];
      if (account === "openbao-bootstrap" && !state.accountPresent) {
        throw notFound(args);
      }
      return ok(`${loginToken}\n`);
    }
    if (args.includes("exec")) {
      if (state.execFails) {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: "error: unable to upgrade connection: pod does not exist",
          code: 1,
        });
      }
      const script = String(args.at(-1) ?? "");
      if (script.includes("auth/kubernetes/login")) {
        state.ordinaryLogins += 1;
        return ok(ordinaryLines(state));
      }
      return ok(removalLines(state, script));
    }
    return ok("");
  });
  return { state, runner: { run } as Runner, run };
}

export function openBaoRepository(
  name: string,
  features: Record<string, boolean> = { openbao: true },
): Repository {
  return {
    root: repoRoot,
    environment: {
      name,
      provider: "managed",
      kubeContext: "kore-nonprod",
      features,
      componentValues: { openbao: [operatorLoginPath] },
    },
  } as unknown as Repository;
}

export function removalRuns(
  run: ReturnType<typeof clusterWith>["run"],
): number {
  return run.mock.calls.filter(
    ([, args]) =>
      args.includes("exec") &&
      !String(args.at(-1) ?? "").includes("auth/kubernetes/login"),
  ).length;
}
