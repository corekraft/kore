import {
  createPublicKey,
  verify as verifySignature,
  type JsonWebKeyInput,
} from "node:crypto";
import type { Caller, SecretRole, TokenVerifier } from "./secrets-api.js";

export type SigningKey = JsonWebKeyInput["key"];

export interface TokenMapping {
  group?: string;
  client?: string;
  suborg: string;
  roles: readonly SecretRole[];
}

export interface KeycloakVerifierOptions {
  issuer: string;
  audience: string;
  keys: (keyId?: string) => Promise<readonly SigningKey[]>;
  now: () => number;
  mapping: readonly TokenMapping[];
  log: (line: string) => void;
}

function describeRow(row: TokenMapping): string {
  const named = [
    row.group === undefined ? undefined : `group ${row.group}`,
    row.client === undefined ? undefined : `client ${row.client}`,
  ]
    .filter((part) => part !== undefined)
    .join(" and ");
  return `${named} (suborg ${row.suborg})`;
}

type Claims = Record<string, unknown>;

function parseObject(encoded: string): Claims | undefined {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Claims)
      : undefined;
  } catch {
    return undefined;
  }
}

function matches(row: TokenMapping, claims: Claims): boolean {
  const groups = Array.isArray(claims.groups) ? claims.groups : [];
  const byGroup = row.group !== undefined && groups.includes(row.group);
  const byClient = row.client !== undefined && claims.azp === row.client;
  return byGroup || byClient;
}

function signatureHolds(
  signingInput: string,
  signature: string,
  key: SigningKey,
): boolean {
  if (signature === "") {
    return false;
  }
  return verifySignature(
    "RSA-SHA256",
    Buffer.from(signingInput),
    createPublicKey({ key, format: "jwk" }),
    Buffer.from(signature, "base64url"),
  );
}

async function signedClaims(
  token: string,
  options: KeycloakVerifierOptions,
): Promise<Claims | undefined> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return undefined;
  }
  const [encodedHeader, encodedPayload, signature] = parts as [
    string,
    string,
    string,
  ];
  const header = parseObject(encodedHeader);
  if (header?.alg !== "RS256" || typeof header.kid !== "string") {
    return undefined;
  }
  const kid = header.kid;
  const key = (await options.keys(kid)).find(
    (candidate) => (candidate as { kid?: unknown }).kid === kid,
  );
  if (key === undefined) {
    return undefined;
  }
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  if (!signatureHolds(signingInput, signature, key)) {
    return undefined;
  }
  const claims = parseObject(encodedPayload);
  if (claims === undefined || claims.iss !== options.issuer) {
    return undefined;
  }
  if (typeof claims.exp !== "number" || claims.exp <= options.now()) {
    return undefined;
  }
  const audiences: unknown[] = Array.isArray(claims.aud)
    ? claims.aud
    : [claims.aud];
  return audiences.includes(options.audience) ? claims : undefined;
}

export function keycloakTokenVerifier(
  options: KeycloakVerifierOptions,
): TokenVerifier {
  return {
    async verify(token: string): Promise<Caller | undefined> {
      const claims = await signedClaims(token, options);
      if (claims === undefined) {
        return undefined;
      }
      const rows = options.mapping.filter((row) => matches(row, claims));
      const [row] = rows;
      if (rows.length > 1) {
        options.log(
          `A verified token matches ${rows.length} rows of the mapping, so no suborg is chosen. The rows are ${rows.map(describeRow).join(" and ")}. Keep one row for each group or client that the token holds, then retry.`,
        );
      }
      if (rows.length !== 1 || row === undefined) {
        return undefined;
      }
      return { suborg: row.suborg, roles: [...row.roles] };
    },
  };
}
