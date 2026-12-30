import type { RunResult } from "../runtime/index.js";
import { failure } from "./openbao-local-login-calls.js";

export type Login =
  | { accepted: true; token: string; seconds: number }
  | { accepted: false; reason: string };

const refusalWords = /permission denied|no handler for route/i;

export interface PlannedChange {
  address: string;
  mode: "data" | "managed";
  actions: string[];
}

export function parseJson(text: string): Record<string, unknown> {
  const body: unknown = JSON.parse(text);
  if (typeof body !== "object" || body === null) {
    throw new Error("an answer of OpenBao is not a JSON object");
  }
  return body as Record<string, unknown>;
}

export function parseLogin(stdout: string): Login {
  const auth = parseJson(stdout).auth as
    { client_token?: unknown; lease_duration?: unknown } | undefined;
  if (typeof auth?.client_token !== "string") {
    throw new Error("the login answer holds no client token");
  }
  return {
    accepted: true,
    token: auth.client_token,
    seconds: Number(auth.lease_duration),
  };
}

export function refusalOf(stderr: string): { reason: string } | undefined {
  const reason = stderr
    .split("\n")
    .map((line) => line.trim())
    .find((line) => refusalWords.test(line));
  return reason === undefined ? undefined : { reason };
}

export function loginOf(result: RunResult): Login {
  if (result.code === 0) {
    return parseLogin(result.stdout);
  }
  const refusal = refusalOf(result.stderr);
  if (refusal === undefined) {
    throw failure("bao write login", result);
  }
  return { accepted: false, ...refusal };
}

export function recoveryShareList(stdout: string): string[] {
  const data = parseJson(stdout).data;
  const answer =
    typeof data === "object" && data !== null
      ? (data as Record<string, unknown>)
      : {};
  const shares = [answer.keys_base64, answer.keys].find(
    (list) => Array.isArray(list) && list.length > 0,
  );
  if (!Array.isArray(shares)) {
    throw new Error(
      "the recovery call returned no share list. Check that the login policy grants sys/rotate/recovery/init",
    );
  }
  return shares.map((share) => String(share));
}

export function plannedChanges(json: string): PlannedChange[] {
  const body = parseJson(json) as {
    resource_changes?: {
      address: string;
      mode?: string;
      change: { actions: string[] };
    }[];
  };
  return (body.resource_changes ?? [])
    .filter(({ change }) => change.actions.some((a) => a !== "no-op"))
    .map(({ address, mode, change }) => ({
      address,
      mode: mode === "data" ? "data" : "managed",
      actions: change.actions,
    }));
}

export function isUnsealed(stdout: string): boolean {
  try {
    return parseJson(stdout).sealed === false;
  } catch {
    return false;
  }
}
