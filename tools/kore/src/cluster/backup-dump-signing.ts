import { readFile } from "node:fs/promises";
import { openbaoFetchFor } from "./backup-openbao-tls.js";
import {
  openbaoAddressVariable,
  openbaoTokenPathVariable,
} from "./backup-openbao-wiring.js";
import { sha256 } from "./export-manifest.js";

export interface DumpSignature {
  keyName: string;
  keyVersion: number;
  manifestSha256: string;
  signature: string;
}

export type DumpSigner = (manifest: string) => Promise<DumpSignature>;

type Fetch = typeof globalThis.fetch;

const ROLE = "kore-backup-dump-signing";
const KEY = "backup-dump";
const SIGN_PATH = `/v1/kore-backup-signing/sign/${KEY}/sha2-256`;
const NOT_SIGNED =
  "the backup dump is not signed, so no signature or manifest was stored";
const NEXT_STEP =
  "check KORE_OPENBAO_ADDR, that the OpenBao pod runs, and the path from the kore-backup pods to OpenBao on port 8200";
const ANSWER_STEP =
  "check that KORE_OPENBAO_ADDR points at OpenBao and that no proxy answers for it";

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error ? error.cause.message : error.message;
}

function causeOf(error: unknown, secrets: readonly string[]): string {
  return secrets
    .reduce(
      (text, secret) => text.split(secret).join("<redacted>"),
      messageOf(error),
    )
    .replace(/\s*\n\s*/g, " ");
}

async function jsonOf(
  response: Response,
  step: string,
  address: string,
): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        `OpenBao's answer to the ${step} at ${address} is not JSON; ${ANSWER_STEP}; ${NOT_SIGNED}`,
      );
    }
    throw new Error(
      `OpenBao's answer to the ${step} at ${address} was cut (${causeOf(error, [])}); ${NEXT_STEP}; ${NOT_SIGNED}`,
    );
  }
}

function clientTokenOf(body: unknown): string {
  const token = (body as { auth?: { client_token?: unknown } }).auth
    ?.client_token;
  if (typeof token !== "string" || token === "") {
    throw new Error(
      `OpenBao answered the Kubernetes login as ${ROLE} with no client token; check that the Kubernetes auth role exists and answers a token; ${NOT_SIGNED}`,
    );
  }
  return token;
}

function signatureOf(body: unknown): string {
  const text = (body as { data?: { signature?: unknown } }).data?.signature;
  if (typeof text !== "string" || text === "") {
    throw new Error(
      `OpenBao's answer to the backup dump signing request has no data.signature text; check that the transit path ${SIGN_PATH} answers a signature; ${NOT_SIGNED}`,
    );
  }
  return text;
}

function parseSignature(text: string): {
  keyVersion: number;
  signature: string;
} {
  const match = /^vault:v([0-9]+):([A-Za-z0-9+/]+={0,2})$/.exec(text);
  if (match === null) {
    throw new Error(
      `OpenBao answered the backup dump signing request with a signature that is not vault:v<number>:<base64>: ${text}; check that the key ${KEY} is an ECDSA P-256 transit key and that the path ${SIGN_PATH} returns its signature; ${NOT_SIGNED}`,
    );
  }
  return { keyVersion: Number(match[1]), signature: match[2]! };
}

async function reach(
  root: string,
  call: () => Promise<Response>,
  step: string,
  secrets: readonly string[],
): Promise<Response> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof Error && error.name === "OpenBaoCaFileError") {
      throw error;
    }
    throw new Error(
      `OpenBao did not answer the ${step} at ${root} (${causeOf(error, secrets)}); ${NEXT_STEP}; ${NOT_SIGNED}`,
    );
  }
}

async function login(
  root: string,
  base: string,
  fetchFn: Fetch,
  readJwt: () => Promise<string>,
): Promise<string> {
  const jwt = await readJwt();
  const response = await reach(
    root,
    () =>
      fetchFn(`${base}/auth/kubernetes/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jwt, role: ROLE }),
        redirect: "error",
      }),
    "Kubernetes login",
    [jwt],
  );
  if (!response.ok) {
    throw new Error(
      `OpenBao refused the Kubernetes login as ${ROLE} (HTTP ${response.status}); check that the role exists and is bound to the ServiceAccount of this job; ${NOT_SIGNED}`,
    );
  }
  return clientTokenOf(await jsonOf(response, "Kubernetes login", root));
}

async function signDigest(
  root: string,
  base: string,
  fetchFn: Fetch,
  token: string,
  digest: string,
): Promise<{ keyVersion: number; signature: string }> {
  const response = await reach(
    root,
    () =>
      fetchFn(`${root}${SIGN_PATH}`, {
        method: "POST",
        headers: {
          "X-Vault-Token": token,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          input: Buffer.from(digest, "utf8").toString("base64"),
        }),
        redirect: "error",
      }),
    "backup dump signing request",
    [token],
  );
  if (!response.ok) {
    throw new Error(
      `OpenBao refused the backup dump signing request (HTTP ${response.status}); check that the role ${ROLE} may sign with the key ${KEY} on the path ${SIGN_PATH}; ${NOT_SIGNED}`,
    );
  }
  return parseSignature(
    signatureOf(await jsonOf(response, "backup dump signing request", root)),
  );
}

export function openbaoDumpSigner(
  address: string,
  readJwt: () => Promise<string>,
  fetchFn: Fetch = fetch,
): DumpSigner {
  const root = address.replace(/\/+$/, "");
  const base = `${root}/v1`;
  return async (manifest) => {
    const digest = sha256(manifest);
    const token = await login(root, base, fetchFn, readJwt);
    const parsed = await signDigest(root, base, fetchFn, token, digest);
    return {
      keyName: KEY,
      keyVersion: parsed.keyVersion,
      manifestSha256: digest,
      signature: parsed.signature,
    };
  };
}

function requiredVariable(
  env: NodeJS.ProcessEnv,
  name: string,
  fix: string,
): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${name} is not set: ${fix}; ${NOT_SIGNED}`);
  }
  return value;
}

export function dumpSignerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  fetchFn?: Fetch,
): DumpSigner {
  return async (manifest) => {
    const address = requiredVariable(
      env,
      openbaoAddressVariable,
      "set it to the address of the OpenBao server the backup job signs at, then run the backup again",
    );
    const tokenPath = requiredVariable(
      env,
      openbaoTokenPathVariable,
      "set it to the projected ServiceAccount token with the audience openbao-backup-sign that the backup job login reads, then run the backup again",
    );
    const transport = fetchFn ?? openbaoFetchFor(address, env) ?? fetch;
    return await openbaoDumpSigner(
      address,
      async () => {
        try {
          return (await readFile(tokenPath, "utf8")).trim();
        } catch (error) {
          throw new Error(
            `cannot read the ServiceAccount token at ${tokenPath}: ${messageOf(error)}; mount the projected ServiceAccount token with the audience openbao-backup-sign there, or set ${openbaoTokenPathVariable}; ${NOT_SIGNED}`,
          );
        }
      },
      transport,
    )(manifest);
  };
}
