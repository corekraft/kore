import type { SecretStore, SecretSummary } from "./secrets-api.js";
import {
  CheckAndSetRefused,
  checkExpectedVersion,
  checkRequestId,
  isCheckAndSetRefusal,
  isReservedName,
  RESERVED_PREFIX,
  requestKeyOf,
  reservedServiceRefusal,
  TOKEN_SERVICE,
} from "./secrets-token-request.js";

export type Transport = (input: string, init: RequestInit) => Promise<Response>;

export interface OpenBaoStoreOptions {
  address: string;
  token: () => string | Promise<string>;
  flagOn: () => boolean;
  transport?: Transport;
  mount?: string;
}

type Send = (
  method: string,
  route: "data" | "metadata" | "subkeys",
  key: string,
  body?: unknown,
  query?: string,
) => Promise<Response>;

export interface TokenKeys {
  version: number;
  keys: string[];
}

export interface TokenStore {
  writeToken(
    suborg: string,
    name: string,
    value: string,
    requestId: string,
    expectedVersion: number,
  ): Promise<{ version: number }>;
  readTokenKeys(suborg: string, name: string): Promise<TokenKeys | undefined>;
  listTokens(suborg: string): Promise<SecretSummary[]>;
}

export function openBaoSecretStore(
  options: OpenBaoStoreOptions,
): SecretStore & TokenStore {
  const base = options.address.replace(/\/+$/, "");
  const mount = options.mount ?? "kore-suborgs";
  const transport: Transport =
    options.transport ?? ((input, init) => fetch(input, init));

  const send: Send = async (method, route, key, body, query = "") => {
    const token = await Promise.resolve(options.token()).catch(() => {
      throw new Error(
        "The token source gave no OpenBao token. Check the token source of the secrets API, then try again.",
      );
    });
    const url = `${base}/v1/${mount}/${route}/${key.split("/").map(encodeURIComponent).join("/")}${query}`;
    const init: RequestInit = {
      method,
      headers: { "X-Vault-Token": token, "Content-Type": "application/json" },
    };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }
    try {
      return await transport(url, init);
    } catch {
      throw new Error(
        `OpenBao cannot be reached at ${base}. Check the address and that OpenBao is running and unsealed, then try again.`,
      );
    }
  };

  return {
    async write(path, value) {
      checkFlag(options.flagOn);
      checkWritePath(path);
      const response = await send("POST", "data", path, { data: { value } });
      if (!response.ok) {
        throw refusal("write", path, response.status, mount);
      }
      const { data } = await readJson<{ data: { version: number } }>(response);
      return { version: data.version };
    },
    async list(suborg) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      const all = await walk(send, mount, suborg, "");
      return all.filter((s) => !isReservedName(s.name.split("/")[0] ?? ""));
    },
    async writeToken(suborg, name, value, requestId, expectedVersion) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkTokenName(name);
      const write = { value, requestId, expectedVersion };
      return putToken(send, mount, `${suborg}/${TOKEN_SERVICE}/${name}`, write);
    },
    async readTokenKeys(suborg, name) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkTokenName(name);
      return readKeys(send, mount, `${suborg}/${TOKEN_SERVICE}/${name}`);
    },
    async listTokens(suborg) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      return walk(send, mount, `${suborg}/${TOKEN_SERVICE}`, "");
    },
  };
}

async function putToken(
  send: Send,
  mount: string,
  path: string,
  write: { value: string; requestId: string; expectedVersion: number },
): Promise<{ version: number }> {
  checkRequestId(write.requestId);
  checkExpectedVersion(write.expectedVersion);
  const response = await send("POST", "data", path, {
    data: { value: write.value, [requestKeyOf(write.requestId)]: "" },
    options: { cas: write.expectedVersion },
  });
  if (!response.ok) {
    if (await isCheckAndSetRefusal(response)) {
      throw new CheckAndSetRefused();
    }
    throw refusal("write", path, response.status, mount);
  }
  const version = (
    await readJson<{ data?: { version?: unknown } } | null>(response)
  )?.data?.version;
  if (typeof version !== "number") {
    throw new Error(
      `OpenBao answered the write of ${path} without a numeric version. Check that the address reaches the KV v2 API of OpenBao, then read the current version of the token before a retry.`,
    );
  }
  return { version };
}

function checkWritePath(path: string): void {
  checkPath(path);
  checkSuborg(path.split("/")[0] ?? "");
  if (isReservedName(path.split("/")[1] ?? "")) {
    throw new Error(reservedServiceRefusal);
  }
}

async function readKeys(
  send: Send,
  mount: string,
  path: string,
): Promise<TokenKeys | undefined> {
  const response = await send("GET", "subkeys", path);
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw refusal("read", path, response.status, mount);
  }
  const { data } = await readJson<{
    data: { metadata?: { version?: number }; subkeys: Record<string, unknown> };
  }>(response);
  const version = data.metadata?.version;
  if (typeof version !== "number") {
    throw new Error(
      `OpenBao answered the read of ${path} without its version. Check that the address reaches the KV v2 API of OpenBao, then try again.`,
    );
  }
  return { version, keys: Object.keys(data.subkeys).sort() };
}

async function walk(
  send: Send,
  mount: string,
  folder: string,
  prefix: string,
): Promise<SecretSummary[]> {
  const found: SecretSummary[] = [];
  for (const key of await keysOf(send, mount, folder)) {
    if (key.endsWith("/")) {
      const child = `${folder}/${key.slice(0, -1)}`;
      found.push(...(await walk(send, mount, child, `${prefix}${key}`)));
    } else {
      found.push({
        name: `${prefix}${key}`,
        versions: await versionsOf(send, mount, `${folder}/${key}`),
      });
    }
  }
  return found;
}

async function keysOf(
  send: Send,
  mount: string,
  folder: string,
): Promise<string[]> {
  const response = await send(
    "GET",
    "metadata",
    folder,
    undefined,
    "?list=true",
  );
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw refusal("list", folder, response.status, mount);
  }
  const { data } = await readJson<{ data: { keys: string[] } }>(response);
  return data.keys;
}

async function versionsOf(
  send: Send,
  mount: string,
  key: string,
): Promise<number[]> {
  const response = await send("GET", "metadata", key);
  if (!response.ok) {
    throw refusal("read", key, response.status, mount);
  }
  const { data } = await readJson<{
    data: { versions: Record<string, unknown> };
  }>(response);
  return Object.keys(data.versions)
    .map(Number)
    .sort((a, b) => a - b);
}

export const SECRETS_API_FLAG = "secrets-api";

function checkFlag(flagOn: () => boolean): void {
  if (!flagOn()) {
    throw new Error(
      `The ${SECRETS_API_FLAG} flag is off, so the OpenBao store refuses every call. Ask the owner to activate ${SECRETS_API_FLAG} after its live proof is recorded, then retry.`,
    );
  }
}

function isSegment(part: string): boolean {
  return part !== "" && part !== "." && part !== "..";
}

function checkPath(path: string): void {
  const parts = path.split("/");
  if (parts.length !== 3 || !parts.every(isSegment)) {
    throw new Error(
      `The secret path must be <suborg>/<service>/<name>, such as acme/billing/api-key. Rename "${path}".`,
    );
  }
}

function checkSuborg(suborg: string): void {
  if (!isSegment(suborg) || suborg.includes("/")) {
    throw new Error(
      `The suborg must be one name, such as acme. Rename "${suborg}".`,
    );
  }
  if (isReservedName(suborg)) {
    throw new Error(
      `The suborg ${suborg} starts with ${RESERVED_PREFIX}, which the platform reserves. Rename the suborg, then retry.`,
    );
  }
}

function checkTokenName(name: string): void {
  if (!isSegment(name) || name.includes("/")) {
    throw new Error(
      "The API token name must be one name, such as billing-sync. Rename the token, then retry.",
    );
  }
}

function refusal(
  action: string,
  path: string,
  status: number,
  mount: string,
): Error {
  return new Error(
    `OpenBao refused the ${action} of ${path} with status ${status}. Check that the token holds the capability for ${path} under the ${mount} mount, then try again.`,
  );
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(
      `OpenBao answered ${response.status} with a body that is not JSON. Check that the address reaches the KV v2 API of OpenBao, then try again.`,
    );
  }
}
