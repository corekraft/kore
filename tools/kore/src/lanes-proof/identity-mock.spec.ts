import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { answerOf, IdentityMock } from "./identity-mock.js";

const issuer = "http://identity:8081";
const signingMock = new IdentityMock(issuer);

function claimsOf(token: string): Record<string, unknown> {
  const [, payload = ""] = token.split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

test("a token with the scope read holds the audience lanes, azp, sub and the scope", () => {
  const mock = new IdentityMock(issuer);
  expect(
    claimsOf(mock.token({ scopes: ["read"], user: "inside-user" })),
  ).toMatchObject({
    aud: "lanes",
    azp: expect.any(String),
    sub: "inside-user",
    scope: "read",
  });
});

test("the key set verifies a token the mock signs, and refuses it once its payload is changed", () => {
  const publicKey = createPublicKey({
    key: signingMock.keySet().keys[0]!,
    format: "jwk",
  });
  const token = signingMock.token({ scopes: ["read"], user: "inside-user" });
  const [header, payload, signature] = token.split(".");
  const forgedPayload = { ...claimsOf(token), scope: "write" };
  const forged = Buffer.from(JSON.stringify(forgedPayload)).toString(
    "base64url",
  );
  const check = (body: string) =>
    verify(
      "sha256",
      Buffer.from(body),
      publicKey,
      Buffer.from(signature!, "base64url"),
    );
  expect(check(`${header}.${payload}`)).toBe(true);
  expect(check(`${header}.${forged}`)).toBe(false);
});

test("the lanes service reads the key set of the identity mock, and mounts the flag state that turns lanes-wayfinder on", () => {
  const compose = parse(
    readFileSync(new URL("./compose.yaml", import.meta.url), "utf8"),
  );
  expect(compose.services.lanes.environment).toMatchObject({
    LANES_PLATFORM_ISSUER: issuer,
    LANES_PLATFORM_JWK_SET_URI: `${issuer}/jwks`,
  });
  expect(compose.services.lanes.configs).toEqual([
    { source: "lanes-flags", target: "/etc/kore/flags/flags.json" },
  ]);
  expect(compose.configs["lanes-flags"].content).toBe(
    '{"lanes-wayfinder": true}',
  );
});

test("the token route refuses a request with no scope, and names the scope to send", () => {
  const answer = answerOf(
    new IdentityMock(issuer),
    "/token",
    new URLSearchParams(),
  );
  expect(answer.status).toBe(400);
  expect(answer.body).toContain("scope=read");
});
