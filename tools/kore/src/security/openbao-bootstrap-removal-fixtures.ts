import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export const loginToken = "made-up-login-token-123";

export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

export const operatorLoginPath =
  "infra/environments/nonprod/values/openbao-operator-login.yaml";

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
  sanitized_code: "0",
  mount_code: "0",
  seal_code: "0",
  old_code: "2",
  old_message: refusedMessage,
  second_code: "2",
  second_message: refusedMessage,
  ordinary_code: "0",
  ordinary_message: "",
};

export function readKeysOf(script: string): string[] {
  return [...script.matchAll(/echo "((?:role|policy)_.+?_code)=/g)].map(
    (match) => match[1] ?? "",
  );
}

export function pathOfReadKey(key: string): string {
  const name = key.replace(/_code$/, "");
  if (name.startsWith("role_")) {
    return `auth/kubernetes/role/${name.slice("role_".length)}`;
  }
  return `sys/policies/acl/${name.slice("policy_".length)}`;
}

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
      const reads = readKeysOf(script)
        .filter((key) => !(key in states))
        .map((key) => `${key}=0`);
      const output = script.includes("auth/kubernetes/login")
        ? ordinaryLines
        : [...lines, ...reads];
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
    root: repoRoot,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext,
      componentValues: { openbao: [operatorLoginPath] },
    },
  } as unknown as Repository;
}

export function execScript(run: ReturnType<typeof runnerWith>["run"]): string {
  const call = run.mock.calls.find(([, args]) => args.includes("exec"));
  return String(call?.[1].at(-1) ?? "");
}
