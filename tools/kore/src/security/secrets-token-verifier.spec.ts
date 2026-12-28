import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { expect, test } from "vitest";
import {
  keycloakTokenVerifier,
  type TokenMapping,
  type KeycloakVerifierOptions,
} from "./secrets-token-verifier.js";

const issuer = "https://keycloak.test/realms/platform";
const audience = "secrets-api";
const kid = "made-up-key-id";
const now = 1_800_000_000;

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256" };

const mapping: TokenMapping[] = [
  { group: "platform-operators", suborg: "acme", roles: ["read", "write"] },
  { client: "agent-billing", suborg: "globex", roles: ["read"] },
];

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function signed(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  key: KeyObject | null = privateKey,
): string {
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(
    JSON.stringify(payload),
  )}`;
  const signature =
    key === null
      ? ""
      : createSign("RSA-SHA256")
          .update(signingInput)
          .sign(key)
          .toString("base64url");
  return `${signingInput}.${signature}`;
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: issuer,
    aud: audience,
    exp: now + 60,
    groups: ["platform-operators"],
    ...overrides,
  };
}

function verifierWith(overrides: Partial<KeycloakVerifierOptions> = {}) {
  return keycloakTokenVerifier({
    issuer,
    audience,
    keys: async () => [jwk],
    now: () => now,
    mapping,
    log: () => {},
    ...overrides,
  });
}

const goodHeader = { alg: "RS256", kid };

test("maps a verified group to the one suborg and roles of its row", async () => {
  const token = signed(goodHeader, claims());
  expect(await verifierWith().verify(token)).toEqual({
    suborg: "acme",
    roles: ["read", "write"],
  });
});

test("maps a verified client to the one suborg and roles of its row", async () => {
  const token = signed(
    goodHeader,
    claims({ groups: [], azp: "agent-billing" }),
  );
  expect(await verifierWith().verify(token)).toEqual({
    suborg: "globex",
    roles: ["read"],
  });
});

test("refuses a token whose payload was changed after it was signed, even to a row of another suborg", async () => {
  const [header, , signature] = signed(goodHeader, claims()).split(".");
  const forgedPayload = base64url(
    JSON.stringify(claims({ groups: [], azp: "agent-billing" })),
  );
  expect(
    await verifierWith().verify(`${header}.${forgedPayload}.${signature}`),
  ).toBeUndefined();
});

test("refuses a token whose key id is not a key of the realm", async () => {
  const token = signed({ alg: "RS256", kid: "other-key" }, claims());
  expect(await verifierWith().verify(token)).toBeUndefined();
});

test("refuses a token of another issuer, an expired token, and a token of another audience", async () => {
  const verifier = verifierWith();
  expect(
    await verifier.verify(
      signed(goodHeader, claims({ iss: "https://other.test/realms/x" })),
    ),
  ).toBeUndefined();
  expect(
    await verifier.verify(signed(goodHeader, claims({ exp: now - 1 }))),
  ).toBeUndefined();
  expect(
    await verifier.verify(signed(goodHeader, claims({ aud: "elsewhere" }))),
  ).toBeUndefined();
});

test("refuses an unsigned token and a token whose algorithm is not RS256", async () => {
  const verifier = verifierWith();
  expect(
    await verifier.verify(signed({ alg: "none" }, claims(), null)),
  ).toBeUndefined();
  expect(
    await verifier.verify(signed({ alg: "HS256", kid }, claims(), privateKey)),
  ).toBeUndefined();
});

test("refuses a token that matches no mapping row", async () => {
  const token = signed(goodHeader, claims({ groups: ["nobody"] }));
  expect(await verifierWith().verify(token)).toBeUndefined();
});

test("refuses a token that matches two mapping rows, so no suborg is chosen", async () => {
  const token = signed(
    goodHeader,
    claims({ groups: ["platform-operators"], azp: "agent-billing" }),
  );
  expect(await verifierWith().verify(token)).toBeUndefined();
});

test("logs the two mapping rows that a token matches, by their group or client and suborg, and no token or claim", async () => {
  const lines: string[] = [];
  const token = signed(
    goodHeader,
    claims({ groups: ["platform-operators"], azp: "agent-billing" }),
  );
  await verifierWith({ log: (line) => lines.push(line) }).verify(token);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("group platform-operators (suborg acme)");
  expect(lines[0]).toContain("client agent-billing (suborg globex)");
  expect(lines[0]).not.toContain(token);
  expect(lines[0]).not.toContain(token.split(".")[1]!);
});

test("logs nothing for a token that matches no mapping row", async () => {
  const lines: string[] = [];
  const token = signed(goodHeader, claims({ groups: ["nobody"] }));
  await verifierWith({ log: (line) => lines.push(line) }).verify(token);
  expect(lines).toEqual([]);
});

test("logs nothing for a token whose signature does not hold, even when it names two rows", async () => {
  const lines: string[] = [];
  const [header, , signature] = signed(
    goodHeader,
    claims({ groups: ["platform-operators"], azp: "agent-billing" }),
  ).split(".");
  const forgedPayload = base64url(
    JSON.stringify(
      claims({ groups: ["platform-operators"], azp: "agent-billing" }),
    ),
  );
  await verifierWith({ log: (line) => lines.push(line) }).verify(
    `${header}.${forgedPayload}x.${signature}`,
  );
  expect(lines).toEqual([]);
});

test("gives a token no more reach than its mapping, whatever suborg a claim names", async () => {
  const token = signed(goodHeader, claims({ suborg: "globex" }));
  expect(await verifierWith().verify(token)).toEqual({
    suborg: "acme",
    roles: ["read", "write"],
  });
});
