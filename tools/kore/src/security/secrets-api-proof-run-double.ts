import type { RunResult } from "../runtime/index.js";

export interface Exchange {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

export function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

export function answer(status: number, body: unknown): RunResult {
  return ok(JSON.stringify({ status, body: JSON.stringify(body) }));
}

export const madeUpReadPath =
  "kore-suborgs/data/proof/billing/made-up-proof-value";
export const madeUpOtherPath =
  "kore-suborgs/data/proof/billing/made-up-proof-other";

export interface MadeUpState {
  made?: string;
  readerToken: string;
}

export function madeUpWriteAnswer(
  exchange: Exchange,
  state: MadeUpState,
): RunResult {
  const body = JSON.parse(exchange.body ?? "{}") as { value?: string };
  const value = body.value ?? "";
  if (!value.startsWith("made-up-")) {
    return answer(400, {
      error:
        "The secret name `made-up-proof-value` starts with `made-up-`, so its value must start with `made-up-` too.",
    });
  }
  state.made = value;
  return answer(200, { service: "billing", name: "made-up-proof-value" });
}

export function openBaoAnswer(
  exchange: Exchange,
  state: MadeUpState,
): RunResult | undefined {
  const token = exchange.headers?.["X-Vault-Token"] ?? "";
  if (exchange.url.includes("/v1/sys/audit/")) {
    return answer(400, {
      errors: ["OpenBao does not enable an audit device through the API"],
    });
  }
  if (exchange.url.includes("/v1/sys/policies/acl/")) {
    return ok(JSON.stringify({ status: 204, body: "" }));
  }
  if (exchange.url.includes("/v1/auth/token/create")) {
    const body = JSON.parse(exchange.body ?? "{}") as { display_name: string };
    const client = `made-up-token-${body.display_name}`;
    if (body.display_name === "made-up-reader") {
      state.readerToken = client;
    }
    return answer(200, { auth: { client_token: client } });
  }
  if (exchange.url.endsWith(`/v1/${madeUpOtherPath}`)) {
    return answer(403, { errors: ["permission denied"] });
  }
  if (exchange.url.endsWith(`/v1/${madeUpReadPath}`)) {
    if (token === state.readerToken && state.made !== undefined) {
      return answer(200, { data: { data: { value: state.made } } });
    }
    return answer(403, { errors: ["permission denied"] });
  }
  return undefined;
}

export function auditText(missing: boolean): RunResult {
  if (missing) {
    return { stdout: "", stderr: "cat: No such file or directory", code: 1 };
  }
  const line = JSON.stringify({
    type: "response",
    request: { operation: "read", path: madeUpReadPath },
    auth: { display_name: "token-made-up-reader" },
  });
  return ok(`${line}\n`);
}
