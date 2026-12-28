import type { SecretSummary } from "./secrets-api.js";
import type {
  OpenBaoStoreOptions,
  Transport,
} from "./secrets-openbao-store.js";
import {
  SecretsServerFailure,
  type FailureCause,
} from "./secrets-server-failure.js";
import { suborgNameRefusal } from "./secrets-token-request.js";

export type Send = (
  method: string,
  route: "data" | "metadata" | "subkeys",
  key: string,
  body?: unknown,
  query?: string,
) => Promise<Response>;

const noTokenMessage =
  "The token source gave no OpenBao token. Check the token source of the secrets API, then try again.";

function tokenCauseOf(error: unknown): FailureCause {
  return error instanceof SecretsServerFailure
    ? error.failureCause
    : "no-token";
}

export function sendTo(
  options: OpenBaoStoreOptions,
  base: string,
  mount: string,
  transport: Transport,
): Send {
  return async (method, route, key, body, query = "") => {
    const token = await Promise.resolve(options.token()).catch(
      (error: unknown) => {
        throw new SecretsServerFailure(noTokenMessage, tokenCauseOf(error));
      },
    );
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
      throw new SecretsServerFailure(
        `OpenBao cannot be reached at ${base}. Check the address and that OpenBao is running and unsealed, then try again.`,
        "unreachable",
      );
    }
  };
}

export async function walk(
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

export function checkFlag(flagOn: () => boolean): void {
  if (!flagOn()) {
    throw new SecretsServerFailure(
      `The ${SECRETS_API_FLAG} flag is off, so the OpenBao store refuses every call. Ask the owner to activate ${SECRETS_API_FLAG} after its live proof is recorded, then retry.`,
      "other",
    );
  }
}

export function isSegment(part: string): boolean {
  return part !== "" && part !== "." && part !== "..";
}

export function checkPath(path: string): void {
  const parts = path.split("/");
  if (parts.length !== 3 || !parts.every(isSegment)) {
    throw new SecretsServerFailure(
      `The secret path must be <suborg>/<service>/<name>, such as acme/billing/api-key. Rename "${path}".`,
      "other",
    );
  }
}

export function checkSuborg(suborg: string): void {
  if (!isSegment(suborg) || suborg.includes("/")) {
    throw new SecretsServerFailure(
      `The suborg must be one name, such as acme. Rename "${suborg}".`,
      "other",
    );
  }
  const suborgRefusal = suborgNameRefusal(suborg);
  if (suborgRefusal !== undefined) {
    throw new Error(suborgRefusal);
  }
}

export function checkScope(scope: string | undefined, target: string): void {
  const suborg = target.split("/")[0]!;
  if (scope !== undefined && suborg !== scope) {
    throw new SecretsServerFailure(
      `This store serves the suborg ${scope}, so it refuses ${target}. Use the store of the suborg of ${target}, then try again.`,
      "other",
    );
  }
}

export function refusal(
  action: string,
  path: string,
  status: number,
  mount: string,
): Error {
  return new SecretsServerFailure(
    `OpenBao refused the ${action} of ${path} with status ${status}. Check that the token holds the capability for ${path} under the ${mount} mount, then try again.`,
    "refused",
  );
}

export async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new SecretsServerFailure(
      `OpenBao answered ${response.status} with a body that is not JSON. Check that the address reaches the KV v2 API of OpenBao, then try again.`,
      "unreadable-answer",
    );
  }
}
