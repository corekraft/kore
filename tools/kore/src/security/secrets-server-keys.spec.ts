import { describe, expect, test, vi } from "vitest";
import {
  signingKeysFor,
  type SecretsServerDeps,
} from "./secrets-server-config.js";

const jwksUrl =
  "https://keycloak.example/realms/platform/protocol/openid-connect/certs";

function keyDeps(clock: () => number, publishedKid: () => string) {
  const deps: SecretsServerDeps = {
    readFile: vi.fn(() => ""),
    fetch: vi.fn(
      async () =>
        new Response(
          JSON.stringify({ keys: [{ kid: publishedKid(), kty: "RSA" }] }),
        ),
    ),
    now: clock,
    log: vi.fn(),
    openApiPath: "openapi.json",
  };
  return deps;
}

describe("the signing keys of the server, after a key rotation", () => {
  test("reads the key set again when a token names a key ID it does not hold, so a rotated key is accepted", async () => {
    let clock = 0;
    let published = "old-key";
    const deps = keyDeps(
      () => clock,
      () => published,
    );
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    published = "new-key";
    clock = 31_000;
    const rotated = await keys("new-key");
    expect(rotated).toContainEqual(expect.objectContaining({ kid: "new-key" }));
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  test("reads the key set at most once in each 30 seconds for unknown key IDs", async () => {
    let clock = 0;
    const deps = keyDeps(
      () => clock,
      () => "old-key",
    );
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    clock = 1_000;
    await keys("unknown-1");
    clock = 5_000;
    await keys("unknown-2");
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    clock = 30_000;
    await keys("unknown-3");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });
});

describe("the reads of the signing keys, while Keycloak fails", () => {
  const failing = async () => {
    throw new Error("the key set host does not answer");
  };

  test("counts a failed try in the 30 seconds, so an invented key ID does not start a read each time", async () => {
    let clock = 0;
    const deps = keyDeps(
      () => clock,
      () => "old-key",
    );
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    vi.mocked(deps.fetch).mockImplementation(failing);
    clock = 31_000;
    await keys("invented-1");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    clock = 35_000;
    await keys("invented-2");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    clock = 61_000;
    await keys("invented-3");
    expect(deps.fetch).toHaveBeenCalledTimes(3);
  });

  test("keeps the cached keys in use while a read fails and the cache is younger than five minutes", async () => {
    let clock = 0;
    const deps = keyDeps(
      () => clock,
      () => "old-key",
    );
    const keys = signingKeysFor(jwksUrl, deps);
    await keys("old-key");
    vi.mocked(deps.fetch).mockImplementation(failing);
    clock = 4 * 60 * 1000;
    const answer = await keys("invented-1");
    expect(answer).toContainEqual(expect.objectContaining({ kid: "old-key" }));
  });

  test("shares one read between requests that arrive at the same time", async () => {
    let clock = 0;
    const deps = keyDeps(
      () => clock,
      () => "old-key",
    );
    const keys = signingKeysFor(jwksUrl, deps);
    await Promise.all([keys("old-key"), keys("invented-1")]);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });
});
