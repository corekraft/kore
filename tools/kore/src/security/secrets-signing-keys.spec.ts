import { describe, expect, test, vi } from "vitest";
import type { SecretsServerDeps } from "./secrets-server-config.js";
import { signingKeysFor } from "./secrets-signing-keys.js";

const jwksUrl =
  "https://keycloak.example/realms/platform/protocol/openid-connect/certs";
const fiveMinutes = 5 * 60 * 1000;
const thirtySeconds = 30 * 1000;

interface Clock {
  now: number;
}

function keySetAnswer(kid: string): Response {
  return new Response(JSON.stringify({ keys: [{ kid, kty: "RSA" }] }));
}

function depsAt(
  clock: Clock,
  answer: () => Promise<Response>,
): SecretsServerDeps {
  return {
    readFile: vi.fn(() => ""),
    fetch: vi.fn(answer),
    now: vi.fn(() => clock.now),
    log: vi.fn(),
    openApiPath: "openapi.json",
  };
}

async function refusalOf(attempt: Promise<unknown>): Promise<string> {
  return attempt.then(
    () => "no refusal",
    (error: Error) => error.message,
  );
}

describe("the signing keys, while the cached set is young", () => {
  test("uses the cached keys for five minutes, then reads the key set again", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(clock, async () => keySetAnswer("old-key"));
    const keys = signingKeysFor(jwksUrl, deps);
    await keys();
    clock.now = fiveMinutes - 1;
    await keys();
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    clock.now = fiveMinutes;
    await keys();
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  test("reads the key set for an unknown key ID only once in each 30 seconds", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(clock, async () => keySetAnswer("old-key"));
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    clock.now = thirtySeconds - 1;
    await keys("unknown-1");
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    clock.now = thirtySeconds;
    const rotated = await keys("unknown-2");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    expect(rotated).toEqual([{ kid: "old-key", kty: "RSA" }]);
  });
});

describe("a second read of the signing keys that fails", () => {
  test("keeps the keys of the last good read in use and logs why", async () => {
    const clock: Clock = { now: 0 };
    let answer = async () => keySetAnswer("old-key");
    const deps = depsAt(clock, () => answer());
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    answer = async () => {
      throw new Error("the key set host does not answer");
    };
    clock.now = 60_000;
    const kept = await keys("unknown-1");
    expect(kept).toEqual([{ kid: "old-key", kty: "RSA" }]);
    expect(deps.log).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenCalledWith(
      "The second read of the Keycloak keys failed. The key set at https://keycloak.example/realms/platform/protocol/openid-connect/certs cannot be reached. Check the chart value `keycloak.jwksUrl` and that Keycloak answers, then retry. The keys of 1970-01-01T00:00:00.000Z stay in use.",
    );
  });
});

describe("a first read of the signing keys that fails", () => {
  test("names the URL and the chart value keycloak.jwksUrl when the key set cannot be reached", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(clock, async () => {
      throw new Error("the key set host does not answer");
    });
    const keys = signingKeysFor(jwksUrl, deps);
    expect(await refusalOf(keys())).toBe(
      "The key set at https://keycloak.example/realms/platform/protocol/openid-connect/certs cannot be reached. Check the chart value `keycloak.jwksUrl` and that Keycloak answers, then retry.",
    );
  });

  test("refuses a key set that answers with an error status", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(clock, async () => new Response("", { status: 503 }));
    const keys = signingKeysFor(jwksUrl, deps);
    expect(await refusalOf(keys())).toBe(
      "The key set at https://keycloak.example/realms/platform/protocol/openid-connect/certs answered 503. Check the chart value `keycloak.jwksUrl`, then restart the server.",
    );
  });

  test("refuses a key set whose body is not JSON", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(
      clock,
      async () => new Response("<html>sign in</html>"),
    );
    const keys = signingKeysFor(jwksUrl, deps);
    expect(await refusalOf(keys())).toBe(
      "The key set at https://keycloak.example/realms/platform/protocol/openid-connect/certs is not JSON. Check that the chart value `keycloak.jwksUrl` names the realm's certs endpoint, then retry.",
    );
  });

  test("refuses a key set whose body holds no key list", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(
      clock,
      async () => new Response(JSON.stringify({ jwks: [] })),
    );
    const keys = signingKeysFor(jwksUrl, deps);
    expect(await refusalOf(keys())).toBe(
      "The key set at https://keycloak.example/realms/platform/protocol/openid-connect/certs holds no key list. Check that the chart value `keycloak.jwksUrl` names the realm's certs endpoint, then retry.",
    );
  });
});

describe("two calls for the signing keys at the same time", () => {
  test("share one read of the key set and get the same keys", async () => {
    const clock: Clock = { now: 0 };
    const deps = depsAt(clock, async () => keySetAnswer("old-key"));
    const keys = signingKeysFor(jwksUrl, deps);
    const [first, second] = await Promise.all([
      keys("old-key"),
      keys("unknown-1"),
    ]);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    expect(first).toEqual([{ kid: "old-key", kty: "RSA" }]);
    expect(second).toEqual([{ kid: "old-key", kty: "RSA" }]);
  });
});
