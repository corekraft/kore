import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { dumpSignerFromEnv, openbaoDumpSigner } from "./backup-dump-signing.js";
import {
  verifySignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";
import { SIGNATURE_SUFFIX, sha256 } from "./export-manifest.js";

const ADDRESS = "http://openbao.example:8200";
const JWT = ["fake", "service-account-jwt"].join(".");
const TOKEN = ["hvs", "fake-client-token"].join(".");
const HEADER = "vault:v3:";
const MANIFEST = '{\n  "version": 1,\n  "environment": "vps"\n}\n';
const DIGEST = sha256(MANIFEST);
const KEY =
  "vps/golden-path/pg-main/app/2026-12-29T04-05-06Z.sql.age.manifest.json";
const EC = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const PUBLIC_KEY = EC.publicKey
  .export({ type: "spki", format: "pem" })
  .toString();

type Fetch = typeof globalThis.fetch;

function answering(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function unreachable(cause: string): TypeError {
  return Object.assign(new TypeError("fetch failed"), {
    cause: new Error(cause),
  });
}

function fakeOpenBao(options: { signatureText?: string } = {}) {
  const signature = sign(
    "SHA256",
    Buffer.from(DIGEST, "utf8"),
    EC.privateKey,
  ).toString("base64");
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === `${ADDRESS}/v1/auth/kubernetes/login`) {
      return answering({ auth: { client_token: TOKEN } });
    }
    if (url === `${ADDRESS}/v1/kore-backup-signing/sign/backup-dump/sha2-256`) {
      return answering({
        data: { signature: options.signatureText ?? `${HEADER}${signature}` },
      });
    }
    throw new Error(`unexpected request to ${url}`);
  });
  return { fetch, signature };
}

async function messageOf(call: Promise<unknown>): Promise<string> {
  const error: unknown = await call.catch((caught: unknown) => caught);
  return (error as Error).message;
}

function signerWith(fetchFn: ReturnType<typeof vi.fn>) {
  return openbaoDumpSigner(ADDRESS, async () => JWT, fetchFn as Fetch);
}

test("the signer logs in as kore-backup-dump-signing and signs the manifest digest on the transit path", async () => {
  const { fetch, signature } = fakeOpenBao();
  const result = await signerWith(fetch)(MANIFEST);

  expect(fetch).toHaveBeenNthCalledWith(
    1,
    `${ADDRESS}/v1/auth/kubernetes/login`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jwt: JWT, role: "kore-backup-dump-signing" }),
      redirect: "error",
    },
  );
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    `${ADDRESS}/v1/kore-backup-signing/sign/backup-dump/sha2-256`,
    {
      method: "POST",
      headers: {
        "X-Vault-Token": TOKEN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        input: Buffer.from(DIGEST, "utf8").toString("base64"),
      }),
      redirect: "error",
    },
  );
  expect(DIGEST).toMatch(/^[0-9a-f]{64}$/);
  const sent = (fetch.mock.calls[1]?.[1] as RequestInit | undefined)?.body;
  expect(typeof sent).toBe("string");
  const body = JSON.parse(sent as string) as Record<string, unknown>;
  expect(body).not.toHaveProperty("signature_algorithm");
  expect(result).toEqual({
    keyName: "backup-dump",
    keyVersion: 3,
    manifestSha256: DIGEST,
    signature,
  });
  expect(JSON.stringify(result)).not.toContain(TOKEN);
  expect(result.signature.startsWith(HEADER)).toBe(false);
});

test("the signer reads its address and JWT path from the environment it is given", async () => {
  const directory = await mkdtemp(join(tmpdir(), "dump-signer-"));
  try {
    const tokenPath = join(directory, "token");
    await writeFile(tokenPath, `${JWT}\n`);
    const { fetch, signature } = fakeOpenBao();
    const result = await dumpSignerFromEnv(
      { KORE_OPENBAO_ADDR: ADDRESS, KORE_OPENBAO_TOKEN_PATH: tokenPath },
      fetch as Fetch,
    )(MANIFEST);
    expect(result).toEqual({
      keyName: "backup-dump",
      keyVersion: 3,
      manifestSha256: DIGEST,
      signature,
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a failed login names the cause, the role and the address, and never the JWT", async () => {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.endsWith("/auth/kubernetes/login")) {
      throw unreachable("connect ECONNREFUSED 10.0.0.5:8200");
    }
    throw new Error("unexpected request");
  });
  const message = await messageOf(signerWith(fetch)(MANIFEST));
  expect(message).toContain("OpenBao did not answer the Kubernetes login");
  expect(message).toContain("connect ECONNREFUSED 10.0.0.5:8200");
  expect(message).toContain(ADDRESS);
  expect(message).toContain(
    "check KORE_OPENBAO_ADDR, that the OpenBao pod runs, and the path from the kore-backup pods to OpenBao on port 8200",
  );
  expect(message).not.toContain("NetworkPolicy");
  expect(message).not.toContain(JWT);

  const refused = vi.fn(async () => new Response("denied", { status: 403 }));
  const refusal = await messageOf(signerWith(refused)(MANIFEST));
  expect(refusal).toContain(
    "OpenBao refused the Kubernetes login as kore-backup-dump-signing (HTTP 403)",
  );
});

test("a login with no client token or no JSON names the cause and the fix", async () => {
  const missing = vi.fn(async () => answering({ auth: {} }));
  expect(await messageOf(signerWith(missing)(MANIFEST))).toContain(
    "OpenBao answered the Kubernetes login as kore-backup-dump-signing with no client token",
  );

  const notJson = vi.fn(async () => new Response("not json", { status: 200 }));
  expect(await messageOf(signerWith(notJson)(MANIFEST))).toContain(
    `OpenBao's answer to the Kubernetes login at ${ADDRESS} is not JSON`,
  );
});

test("a failed signing call names the cause and the path, and never the token", async () => {
  const transport = vi.fn(async (url: string) => {
    if (url.endsWith("/auth/kubernetes/login")) {
      return answering({ auth: { client_token: TOKEN } });
    }
    throw unreachable(`socket hang up while sending ${TOKEN}`);
  });
  const message = await messageOf(signerWith(transport)(MANIFEST));
  expect(message).toContain(
    "OpenBao did not answer the backup dump signing request",
  );
  expect(message).toContain("socket hang up while sending <redacted>");
  expect(message).not.toContain(TOKEN);

  const refused = vi.fn(async (url: string) => {
    if (url.endsWith("/auth/kubernetes/login")) {
      return answering({ auth: { client_token: TOKEN } });
    }
    return new Response("denied", { status: 403 });
  });
  const refusal = await messageOf(signerWith(refused)(MANIFEST));
  expect(refusal).toContain(
    "OpenBao refused the backup dump signing request (HTTP 403)",
  );
});

test("an answer that is not vault:v<number>:<base64> is refused with the cause", async () => {
  const { fetch } = fakeOpenBao({ signatureText: "not-a-vault-signature" });
  const message = await messageOf(signerWith(fetch)(MANIFEST));
  expect(message).toContain(
    "OpenBao answered the backup dump signing request with a signature that is not vault:v<number>:<base64>",
  );
  expect(message).toContain("not-a-vault-signature");

  const missing = vi.fn(async (url: string) => {
    if (url.endsWith("/auth/kubernetes/login")) {
      return answering({ auth: { client_token: TOKEN } });
    }
    return answering({ data: {} });
  });
  expect(await messageOf(signerWith(missing)(MANIFEST))).toContain(
    "OpenBao's answer to the backup dump signing request has no data.signature text",
  );
});

test("the signature the signer returns verifies with the restore verifier under the EC P-256 key", async () => {
  const { fetch } = fakeOpenBao();
  const result = await signerWith(fetch)(MANIFEST);
  const keys: SigningKeyList = {
    vps: [{ name: "backup-dump", version: 3, publicKey: PUBLIC_KEY }],
  };
  expect(() =>
    verifySignedManifest(
      {
        key: KEY,
        bytes: MANIFEST,
        signature: JSON.stringify(result),
      },
      "vps",
      keys,
    ),
  ).not.toThrow();
  const bytes = JSON.stringify(result);
  expect(() =>
    verifySignedManifest(
      {
        key: KEY,
        bytes: MANIFEST.replace("vps", "vpS"),
        signature: bytes,
      },
      "vps",
      keys,
    ),
  ).toThrow();
  expect(`${KEY}${SIGNATURE_SUFFIX}`).toBe(
    "vps/golden-path/pg-main/app/2026-12-29T04-05-06Z.sql.age.manifest.json.sig",
  );
});
