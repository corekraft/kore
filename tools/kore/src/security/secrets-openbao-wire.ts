import type { SecretSummary } from "./secrets-api.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";

export type Send = (
  method: string,
  route: "data" | "metadata",
  key: string,
  body?: unknown,
  query?: string,
) => Promise<Response>;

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

function isSegment(part: string): boolean {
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
