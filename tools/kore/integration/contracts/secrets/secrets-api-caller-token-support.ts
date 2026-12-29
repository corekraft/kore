import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import {
  keycloakTokenVerifier,
  type Caller,
  type TokenMapping,
  type TokenVerifier,
} from "../../../src/security/index.js";

export type Claims = Record<string, unknown>;

export const identityIssuer = "https://sso.example.test/realms/kore";
export const callerAudience = "secrets-api";
export const callerGroup = "acme-operators";
export const callerClient = "acme-cli";
export const serviceClient = "acme-service";

const callerMapping: TokenMapping[] = [
  { suborg: "acme", group: callerGroup, roles: ["read"] },
  { suborg: "acme", client: serviceClient, roles: ["read"] },
];

const mappedCaller: Caller = { suborg: "acme", roles: ["read"] };

const lifetimeSeconds = 300;
const keyId = "identity-key-1";

export const identityRules = {
  carriesClaims:
    "the caller token holds the audience secrets-api and a group or an azp",
  accepted:
    "a caller token with the audience secrets-api and a mapped group is accepted as the mapped suborg",
  acceptedByClient:
    "a caller token with the audience secrets-api and an azp, but no groups, is accepted as the mapped suborg",
  wrongAudience: "a token with another audience is refused",
  wrongIssuer: "a token from another issuer is refused",
  oldToken: "an old token is refused",
  noMapping: "a caller with no mapping is refused",
} as const;

export interface IdentityIssuer {
  jwk: JsonWebKey & { kid: string };
  issue(overrides?: Claims): string;
}

export interface IssuerDefect {
  claims?: (claims: Claims) => Claims;
  signsWithRogueKey?: boolean;
}

export type VerifierFor = (issuer: IdentityIssuer) => TokenVerifier;

const nowSeconds = () => Math.floor(Date.now() / 1000);

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const decodeClaims = (token: string): Claims =>
  JSON.parse(
    Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
  ) as Claims;

const generateKey = (): KeyObject =>
  generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

export function createIdentityIssuerStub(
  defect: IssuerDefect = {},
): IdentityIssuer {
  const trusted = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signingKey = defect.signsWithRogueKey
    ? generateKey()
    : trusted.privateKey;
  const claimsOf = defect.claims ?? ((claims: Claims) => claims);
  return {
    jwk: {
      ...trusted.publicKey.export({ format: "jwk" }),
      kid: keyId,
      alg: "RS256",
      use: "sig",
    },
    issue(overrides: Claims = {}) {
      const now = nowSeconds();
      const issuedClaims = claimsOf({
        iss: identityIssuer,
        aud: callerAudience,
        azp: callerClient,
        groups: [callerGroup],
        iat: now,
        exp: now + lifetimeSeconds,
      });
      const claims = { ...issuedClaims, ...overrides };
      const signingInput = `${encode({ alg: "RS256", typ: "JWT", kid: keyId })}.${encode(claims)}`;
      const signature = sign(
        "sha256",
        Buffer.from(signingInput),
        signingKey,
      ).toString("base64url");
      return `${signingInput}.${signature}`;
    },
  };
}

export const realVerifierFor: VerifierFor = (issuer) =>
  keycloakTokenVerifier({
    issuer: identityIssuer,
    audience: callerAudience,
    keys: async () => [issuer.jwk],
    now: nowSeconds,
    mapping: callerMapping,
    log: () => undefined,
  });

export const acceptsEveryToken: VerifierFor = () => ({
  verify: async () => ({ suborg: "acme", roles: ["read"] }),
});

const carriesContractClaims = (claims: Claims): boolean => {
  const audiences: unknown[] = Array.isArray(claims.aud)
    ? claims.aud
    : [claims.aud];
  const groups: unknown[] = Array.isArray(claims.groups) ? claims.groups : [];
  const hasClient = typeof claims.azp === "string" && claims.azp !== "";
  return (
    audiences.includes(callerAudience) &&
    (groups.includes(callerGroup) || hasClient)
  );
};

const isMappedCaller = (caller: Caller | undefined): boolean =>
  caller !== undefined &&
  caller.suborg === mappedCaller.suborg &&
  caller.roles.length === 1 &&
  caller.roles[0] === "read";

const refusals = (): ReadonlyArray<{ rule: string; overrides: Claims }> => [
  {
    rule: identityRules.wrongAudience,
    overrides: { aud: "billing-api" },
  },
  {
    rule: identityRules.wrongIssuer,
    overrides: { iss: "https://sso.example.test/realms/other" },
  },
  {
    rule: identityRules.oldToken,
    overrides: { exp: nowSeconds() - 60 },
  },
  {
    rule: identityRules.noMapping,
    overrides: { groups: ["globex-operators"], azp: "globex-cli" },
  },
];

export async function checkCallerTokenContract(
  issuer: IdentityIssuer,
  verifierFor: VerifierFor = realVerifierFor,
): Promise<string[]> {
  const verifier = verifierFor(issuer);
  const violations: string[] = [];
  if (!carriesContractClaims(decodeClaims(issuer.issue()))) {
    violations.push(identityRules.carriesClaims);
  }
  if (!isMappedCaller(await verifier.verify(issuer.issue()))) {
    violations.push(identityRules.accepted);
  }
  if (
    !isMappedCaller(
      await verifier.verify(
        issuer.issue({ groups: undefined, azp: serviceClient }),
      ),
    )
  ) {
    violations.push(identityRules.acceptedByClient);
  }
  for (const { rule, overrides } of refusals()) {
    if ((await verifier.verify(issuer.issue(overrides))) !== undefined) {
      violations.push(rule);
    }
  }
  return violations;
}

const replacing =
  (values: Claims) =>
  (claims: Claims): Claims => ({ ...claims, ...values });

const without =
  (key: string) =>
  (claims: Claims): Claims =>
    Object.fromEntries(Object.entries(claims).filter(([name]) => name !== key));

export const brokenIdentityIssuers: ReadonlyArray<{
  description: string;
  defect: IssuerDefect;
  breaks: string;
}> = [
  {
    description: "puts the audience billing-api in every token",
    defect: { claims: replacing({ aud: "billing-api" }) },
    breaks: identityRules.accepted,
  },
  {
    description: "leaves both the groups and the azp claims out of every token",
    defect: { claims: (claims) => without("azp")(without("groups")(claims)) },
    breaks: identityRules.carriesClaims,
  },
  {
    description: "names another issuer in every token",
    defect: {
      claims: replacing({ iss: "https://sso.example.test/realms/other" }),
    },
    breaks: identityRules.accepted,
  },
  {
    description: "issues every token already expired",
    defect: { claims: replacing({ exp: nowSeconds() - 60 }) },
    breaks: identityRules.accepted,
  },
  {
    description: "signs every token with a key the verifier does not trust",
    defect: { signsWithRogueKey: true },
    breaks: identityRules.accepted,
  },
];
