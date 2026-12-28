import type { SecretsServerDeps } from "./secrets-server-config.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import type { SigningKey } from "./secrets-token-verifier.js";

const keyCacheMilliseconds = 5 * 60 * 1000;
const unknownKeyReadMilliseconds = 30 * 1000;

interface CachedKeys {
  keys: SigningKey[];
  loadedAt: number;
}

function needsRead(
  cached: CachedKeys,
  lastTryAt: number,
  keyId: string | undefined,
  now: number,
): boolean {
  if (now - cached.loadedAt >= keyCacheMilliseconds) {
    return true;
  }
  const unknown =
    keyId !== undefined &&
    !cached.keys.some((key) => (key as { kid?: unknown }).kid === keyId);
  return unknown && now - lastTryAt >= unknownKeyReadMilliseconds;
}

async function fetchKeySet(
  url: string,
  deps: SecretsServerDeps,
): Promise<SigningKey[]> {
  let response: Response;
  try {
    response = await deps.fetch(url);
  } catch {
    throw new SecretsServerFailure(
      `The key set at ${url} cannot be reached. Check the chart value \`keycloak.jwksUrl\` and that Keycloak answers, then retry.`,
    );
  }
  if (!response.ok) {
    throw new SecretsServerFailure(
      `The key set at ${url} answered ${response.status}. Check the chart value \`keycloak.jwksUrl\`, then restart the server.`,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new SecretsServerFailure(
      `The key set at ${url} is not JSON. Check that the chart value \`keycloak.jwksUrl\` names the realm's certs endpoint, then retry.`,
    );
  }
  const keys =
    typeof body === "object" && body !== null && "keys" in body
      ? body.keys
      : undefined;
  if (!Array.isArray(keys)) {
    throw new SecretsServerFailure(
      `The key set at ${url} holds no key list. Check that the chart value \`keycloak.jwksUrl\` names the realm's certs endpoint, then retry.`,
    );
  }
  return keys as SigningKey[];
}

export function signingKeysFor(
  url: string,
  deps: SecretsServerDeps,
): (keyId?: string) => Promise<SigningKey[]> {
  let cached: CachedKeys | undefined;
  let lastTryAt = 0;
  let inFlight: Promise<SigningKey[]> | undefined;

  const read = async (now: number): Promise<SigningKey[]> => {
    lastTryAt = now;
    try {
      const keys = await fetchKeySet(url, deps);
      cached = { keys, loadedAt: now };
      return keys;
    } catch (error) {
      if (
        cached !== undefined &&
        now - cached.loadedAt < keyCacheMilliseconds
      ) {
        const reason = error instanceof Error ? error.message : String(error);
        const keysTime = new Date(cached.loadedAt).toISOString();
        deps.log(
          `The second read of the Keycloak keys failed. ${reason} The keys of ${keysTime} stay in use.`,
        );
        return cached.keys;
      }
      throw error;
    }
  };

  return async (keyId) => {
    const now = deps.now();
    if (cached !== undefined && !needsRead(cached, lastTryAt, keyId, now)) {
      return cached.keys;
    }
    inFlight ??= read(now).finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  };
}
