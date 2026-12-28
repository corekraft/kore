import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";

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
  if (state.ordinaryOk) {
    return "ordinary_code=0\n";
  }
  return [
    "ordinary_code=2",
    'ordinary_message=Error writing data to auth/kubernetes/login: Code: 400. Errors: * invalid role name "kore-credential-provider"',
  ].join("\n");
}

function removalLines(state: ClusterState): string {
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
  state.mountPresent = false;
  return [
    "login_code=0",
    "sanitized_code=0",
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
      const script = String(args.at(-1) ?? "");
      return ok(
        script.includes("auth/kubernetes/login")
          ? ordinaryLines(state)
          : removalLines(state),
      );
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
    root: "/repo",
    environment: {
      name,
      provider: "managed",
      kubeContext: "kore-nonprod",
      features,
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
