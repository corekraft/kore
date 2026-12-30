import { vi } from "vitest";
import type { Caller, TokenVerifier } from "./secrets-api.js";
import type { ServerOptions } from "./secrets-server.js";
import type { Transport } from "./secrets-openbao-store.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";
import { drillValueSha256 } from "./secrets-first-value-gate.js";

const word = (...parts: string[]) => parts.join("-");
export const value = word("sample", "payload", "7e2a");
export const serviceToken = word("made", "up", "service", "account");
export const clientToken = word("made", "up", "client", "token");
export const writerToken = word("token", "acme", "writer");
export const outsiderToken = word("token", "globex", "writer");
export const callers: Record<string, Caller> = {
  [writerToken]: { suborg: "acme", roles: ["write"] },
  [outsiderToken]: { suborg: "globex", roles: ["write"] },
};
export const path = "/v1/suborgs/acme/secrets/billing/api-key";
export const document = { openapi: "3.1.0", info: { title: "Secrets API" } };

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function fakeOpenBao() {
  const transport = vi.fn<Transport>(async (input, init) => {
    const url = new URL(input);
    if (url.pathname === "/v1/auth/kubernetes/login") {
      return json(200, { auth: { client_token: clientToken } });
    }
    const token = new Headers(init.headers).get("X-Vault-Token");
    if (token !== clientToken) {
      return json(403, { errors: ["permission denied"] });
    }
    const readsVersion =
      init.method === "GET" &&
      url.pathname.includes("/metadata/") &&
      url.searchParams.get("list") === null;
    if (readsVersion) {
      return json(200, { data: { current_version: 3 } });
    }
    return json(200, { data: { version: 1 } });
  });
  return transport;
}

export function optionsWith(
  transport: Transport,
  overrides: Partial<ServerOptions> = {},
): ServerOptions {
  const verifier: TokenVerifier = {
    verify: async (token) => callers[token],
  };
  return {
    verifier,
    openBaoAddress: "https://openbao.test:8200",
    readServiceAccountToken: async () => serviceToken,
    transport,
    openApiDocument: document,
    flagOn: () => true,
    environment: "kore-nonprod",
    firstValue: {
      read: async () => ({
        restoreDrillPassed: true,
        snapshotJobRan: true,
        offBoxCopiesConfirmed: true,
        listenerSpeaksTls: true,
      }),
    },
    drillValueHash: { read: async () => drillValueSha256(value) },
    log: vi.fn(),
    maxBodyBytes: 1024,
    restorableBackup: refusesEveryRestorableBackup,
    ...overrides,
  };
}

export function writeRequest(token?: string, body = JSON.stringify({ value })) {
  return {
    method: "PUT",
    url: path,
    authorization: token === undefined ? undefined : `Bearer ${token}`,
    body,
  };
}
