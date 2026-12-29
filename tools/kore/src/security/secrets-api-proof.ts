import {
  generateKeyPairSync,
  sign,
  type JsonWebKeyInput,
  type KeyObject,
} from "node:crypto";
import { firstValueFacts } from "./secrets-first-value-gate.js";
import {
  madeUpCheckNames,
  madeUpChecks,
  madeUpEnvironment,
  openBaoKvPath,
  proofMadeUpName,
  type MadeUpAnswers,
} from "./secrets-api-proof-made-up.js";
import type { TokenMapping } from "./secrets-token-verifier.js";

export { reportMadeUp } from "./secrets-api-proof-made-up.js";

export type JsonWebKey = JsonWebKeyInput["key"] & {
  kid?: string;
  alg?: string;
  use?: string;
};

export const proofNamespacePrefix = "secrets-api-proof-";
export const proofPartOfKey = "app.kubernetes.io/part-of";
export function proofLabelSelector(namespace: string): string {
  return `${proofPartOfKey}=${namespace}`;
}
export const proofNodeContainer = "k3d-kore-local-server-0";
export const proofContext = "k3d-kore-local";
export const proofSuborg = "proof";
export const otherSuborg = "other";
export { proofDeployments } from "./secrets-api-proof-deployments.js";
export const proofService = "billing";
export const proofSecretName = "api-key";
export const proofSecretPath = `${proofService}/${proofSecretName}`;
export const proofMadeUpReadPath = openBaoKvPath(
  proofSuborg,
  `${proofService}/${proofMadeUpName}`,
);
export const proofReservedService = "kore-api-tokens";
export const proofReservedPath = `${proofReservedService}/proof-token`;
export const seededVersion = 1;
export const proofIssuer = "https://keycloak.proof.invalid/realms/kore-proof";
export const proofAudience = "secrets-api";
export const proofWriterGroup = "proof-writers";
export const proofOtherGroup = "proof-other";
export const openBaoImage =
  "quay.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";

const runIdPattern = /^[0-9a-f]{12}$/;
const suborgPattern = /^[a-z0-9-]+$/;

export interface ProofNames {
  runId: string;
  namespace: string;
  imageRepository: string;
  image: string;
  binding: string;
  openBaoAddress: string;
  jwksUrl: string;
  serverAddress: string;
}

export function proofNames(runId: string): ProofNames {
  if (!runIdPattern.test(runId)) {
    throw new Error(
      "The run id must be twelve lowercase hex digits, such as 0123456789ab. Pass a run id of that form, or leave it out so the proof makes one, then run it again.",
    );
  }
  const imageRepository = "kore-proof/secrets-api";
  const namespace = `${proofNamespacePrefix}${runId}`;
  const service = (name: string, port: number) =>
    `http://${name}.${namespace}.svc.cluster.local:${port}`;
  return {
    runId,
    namespace,
    imageRepository,
    image: `${imageRepository}:${runId}`,
    binding: `${namespace}-openbao-review`,
    openBaoAddress: service("openbao", 8200),
    jwksUrl: `${service("proof-jwks", 8080)}/jwks.json`,
    serverAddress: service("secrets-api", 8080),
  };
}

export function renderSuborgPolicy(template: string, suborg: string): string {
  if (!suborgPattern.test(suborg) || suborg.startsWith("kore-")) {
    throw new Error(
      `The suborg "${suborg}" is not a suborg name. Use lowercase letters, digits and hyphens, without the prefix kore-, then render the policy again.`,
    );
  }
  return template.replaceAll("${suborg}", suborg);
}

export interface ProofKeys {
  kid: string;
  privateKey: KeyObject;
  jwks: { keys: JsonWebKey[] };
}

export function mintProofKeys(kid: string): ProofKeys {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: "jwk" });
  return {
    kid,
    privateKey,
    jwks: { keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }] },
  };
}

export interface ProofClaims {
  issuer: string;
  audience: string;
  groups: readonly string[];
  expiresAt: number;
}

export function signProofToken(keys: ProofKeys, claims: ProofClaims): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: keys.kid }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: claims.issuer,
      aud: claims.audience,
      exp: claims.expiresAt,
      groups: claims.groups,
      sub: "made-up-proof-caller",
    }),
  ).toString("base64url");
  const input = `${header}.${payload}`;
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(input),
    keys.privateKey,
  ).toString("base64url");
  return `${input}.${signature}`;
}

export const proofMapping: TokenMapping[] = [
  { group: proofWriterGroup, suborg: proofSuborg, roles: ["read", "write"] },
  { group: proofOtherGroup, suborg: otherSuborg, roles: ["read", "write"] },
];

export function serverValues(names: ProofNames): Record<string, unknown> {
  return {
    image: {
      repository: names.imageRepository,
      tag: names.runId,
      pullPolicy: "IfNotPresent",
    },
    flag: "on",
    madeUpValues: "on",
    environment: madeUpEnvironment,
    openBao: { address: names.openBaoAddress },
    keycloak: {
      issuer: proofIssuer,
      audience: proofAudience,
      jwksUrl: names.jwksUrl,
    },
    mapping: proofMapping,
  };
}

export interface ServerAnswer {
  status: number;
  body: string;
}

export interface BrokenBodyAnswers {
  list: ServerAnswer;
  restartsBefore: number;
  restartsAfter: number;
}
export interface ProofAnswers extends MadeUpAnswers {
  list: ServerAnswer;
  noToken: ServerAnswer;
  wrongSuborg: ServerAnswer;
  writeGate: ServerAnswer;
  writeGateVersionBefore: number | undefined;
  writeGateVersionAfter: number | undefined;
  afterBrokenBody: BrokenBodyAnswers;
  reservedDelete: ServerAnswer;
  reservedVersionAfterDelete: number | undefined;
  logs: string;
}

export interface ProofCheck {
  name: string;
  holds: boolean;
  detail: string;
}
const baseCheckNames = {
  serverListens: "the server log says it listens with the flag secrets-api on",
  listNamesSecret:
    "the list call answers 200 with the name and version of billing/api-key",
  listHoldsNoValue: "the list answer holds no made-up value",
  refusesNoToken: "a call with no token is refused with 401 and no value",
  refusesOtherSuborg:
    "a valid token of another suborg is refused with 403 on the proof suborg and no value",
  writeGateRefuses:
    "the first-value gate refuses a write with 409, names the missing facts and no value",
  writeGateKeepsVersion:
    "the refused 409 write under a name with no made-up- start leaves the store entry at the same version",
  brokenBodyKeepsServer:
    "a request whose body breaks off leaves the server up: the list call still answers 200 with the secret, and the server pod has no new restart",
  logHoldsNoValue: "no server log line holds a made-up value",
  refusesReservedDelete:
    "a delete of a kore- service with the current version is refused with 400, and the entry keeps its version",
} as const;

export const proofCheckNames = {
  ...baseCheckNames,
  ...madeUpCheckNames,
} as const;

export const listCheckName = proofCheckNames.listNamesSecret;
function parseBody(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return undefined;
  }
}

function holdsSecret(body: string): boolean {
  const parsed = parseBody(body) as
    { secrets?: { name?: unknown; versions?: unknown }[] } | undefined;
  return (parsed?.secrets ?? []).some(
    (secret) =>
      secret.name === proofSecretPath &&
      Array.isArray(secret.versions) &&
      secret.versions.includes(1),
  );
}

function writeGateVersionCheck(answers: ProofAnswers): ProofCheck {
  return {
    name: proofCheckNames.writeGateKeepsVersion,
    holds:
      answers.writeGateVersionBefore !== undefined &&
      answers.writeGateVersionBefore === answers.writeGateVersionAfter,
    detail: `the 409 write under a name with no made-up- start to ${proofSecretPath} had version ${answers.writeGateVersionBefore ?? "none"} before it and ${answers.writeGateVersionAfter ?? "none"} after it`,
  };
}

export function checkProofAnswers(
  answers: ProofAnswers,
  values: readonly string[],
): ProofCheck[] {
  const holdsValue = (text: string) =>
    values.some((value) => text.includes(value));
  const refused = (answer: ServerAnswer, status: number) =>
    answer.status === status && !holdsValue(answer.body);
  return [
    {
      name: proofCheckNames.serverListens,
      holds: answers.logs.includes("The flag secrets-api is on."),
      detail: "the server log has no line that says the flag is on",
    },
    {
      name: proofCheckNames.listNamesSecret,
      holds: answers.list.status === 200 && holdsSecret(answers.list.body),
      detail: `the list call answered ${answers.list.status} without the secret and its version`,
    },
    {
      name: proofCheckNames.listHoldsNoValue,
      holds: !holdsValue(answers.list.body),
      detail: "the list answer holds a made-up value",
    },
    {
      name: proofCheckNames.refusesNoToken,
      holds: refused(answers.noToken, 401),
      detail: `the call with no token answered ${answers.noToken.status}, or its answer holds a made-up value`,
    },
    {
      name: proofCheckNames.refusesOtherSuborg,
      holds: refused(answers.wrongSuborg, 403),
      detail: `the call of another suborg answered ${answers.wrongSuborg.status}, or its answer holds a made-up value`,
    },
    {
      name: proofCheckNames.writeGateRefuses,
      holds:
        refused(answers.writeGate, 409) &&
        answers.writeGate.body.includes("first application value") &&
        firstValueFacts.every((fact) => answers.writeGate.body.includes(fact)),
      detail: `the write answered ${answers.writeGate.status}, or its answer is not the first-value refusal, or it does not name all of ${firstValueFacts.join(", ")}, or it holds a made-up value`,
    },
    writeGateVersionCheck(answers),
    {
      name: proofCheckNames.brokenBodyKeepsServer,
      holds:
        answers.afterBrokenBody.list.status === 200 &&
        holdsSecret(answers.afterBrokenBody.list.body) &&
        answers.afterBrokenBody.restartsAfter ===
          answers.afterBrokenBody.restartsBefore,
      detail: `the list call after the broken body answered ${answers.afterBrokenBody.list.status} without the secret, or the server pod restarted from ${answers.afterBrokenBody.restartsBefore} to ${answers.afterBrokenBody.restartsAfter} times`,
    },
    {
      name: proofCheckNames.refusesReservedDelete,
      holds:
        answers.reservedDelete.status === 400 &&
        answers.reservedVersionAfterDelete === seededVersion,
      detail: `the delete of ${proofReservedPath} answered ${answers.reservedDelete.status}, or the entry has version ${answers.reservedVersionAfterDelete ?? "none"} after it, not ${seededVersion}`,
    },
    {
      name: proofCheckNames.logHoldsNoValue,
      holds: !holdsValue(answers.logs),
      detail: "a server log line holds a made-up value",
    },
    ...madeUpChecks(answers, values, proofMadeUpReadPath),
  ];
}

export function failedCheckNames(checks: readonly ProofCheck[]): string[] {
  return checks.filter((check) => !check.holds).map((check) => check.name);
}
