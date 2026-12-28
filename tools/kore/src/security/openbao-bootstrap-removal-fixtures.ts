import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export const loginToken = "made-up-login-token-123";

export const refusedMessage =
  "Error writing data to auth/bootstrap/login: Error making API request. Code: 403. Errors: * permission denied";

export const deniedMessage =
  "Error disabling auth method bootstrap: Error making API request. Code: 403. Errors: * permission denied";

export const networkMessage =
  "Error writing data to auth/bootstrap/login: dial tcp 127.0.0.1:8200: connect: connection refused";

export const serverErrorMessage =
  "Error writing data to auth/bootstrap/login: Code: 500. Errors: * internal error";

const defaults: Record<string, string> = {
  login_code: "0",
  before_code: "0",
  before_message: "",
  mount_code: "0",
  seal_code: "0",
  old_code: "2",
  old_message: refusedMessage,
  second_code: "2",
  second_message: refusedMessage,
  ordinary_code: "0",
  ordinary_message: "",
};

export function runnerWith(
  overrides: Record<string, string> = {},
  options: { accountPresent?: boolean } = {},
) {
  const states: Record<string, string> = { ...defaults, ...overrides };
  const lines = Object.entries(states).map(([key, value]) => `${key}=${value}`);
  const ordinaryLines = [
    `ordinary_code=${states.ordinary_code}`,
    `ordinary_message=${states.ordinary_message}`,
  ];
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    if (args.includes("create")) {
      return { stdout: `${loginToken}\n`, stderr: "", code: 0 };
    }
    if (args.includes("exec")) {
      const script = String(args.at(-1) ?? "");
      const output = script.includes("auth/kubernetes/login")
        ? ordinaryLines
        : lines;
      return { stdout: `${output.join("\n")}\n`, stderr: "", code: 0 };
    }
    if (args.includes("serviceaccount") && args.includes("get")) {
      return {
        stdout: options.accountPresent
          ? "serviceaccount/openbao-bootstrap\n"
          : "",
        stderr: "",
        code: 0,
      };
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } as Runner, run };
}

export function repository(kubeContext: string | undefined): Repository {
  return {
    root: "/repo",
    environment: { name: "local", provider: "k3d", kubeContext },
  } as unknown as Repository;
}

export function execScript(run: ReturnType<typeof runnerWith>["run"]): string {
  const call = run.mock.calls.find(([, args]) => args.includes("exec"));
  return String(call?.[1].at(-1) ?? "");
}
