import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  openbaoDumpSigner,
  verifySignedManifest,
  type SigningKeyList,
} from "../../src/cluster/index.js";
import {
  rootToken,
  startBao,
  stopAfterFailure,
  stopBao,
  type ScratchBao,
} from "./suborg-api-token-openbao-support.js";

const MOUNT = "kore-backup-signing";
const KEY = "backup-dump";
const RSA_KEY = "backup-dump-rsa";
const JWT = ["made", "up", "service-account-jwt"].join(".");
const MANIFEST = '{\n  "version": 1,\n  "environment": "vps"\n}\n';
const OBJECT =
  "vps/golden-path/pg-main/app/2026-12-29T04-05-06Z.sql.age.manifest.json";

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function mountTransit(address: string): Promise<void> {
  const answer = await fetch(`${address}/v1/sys/mounts/${MOUNT}`, {
    method: "POST",
    headers: { "X-Vault-Token": rootToken, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "transit" }),
  });
  if (answer.status !== 204) {
    throw new Error(
      `The scratch OpenBao refused to mount ${MOUNT} as transit, with status ${answer.status}. Read its logs, then retry.`,
    );
  }
}

async function createKey(
  address: string,
  name: string,
  type: string,
): Promise<void> {
  const answer = await fetch(`${address}/v1/${MOUNT}/keys/${name}`, {
    method: "POST",
    headers: { "X-Vault-Token": rootToken, "Content-Type": "application/json" },
    body: JSON.stringify({ type }),
  });
  if (answer.status !== 200 && answer.status !== 204) {
    throw new Error(
      `The scratch OpenBao refused to create the transit key ${name} of type ${type}, with status ${answer.status}. Read its logs, then retry.`,
    );
  }
}

async function readPublicKey(
  address: string,
  name: string,
): Promise<{ version: number; publicKey: string }> {
  const answer = await fetch(`${address}/v1/${MOUNT}/keys/${name}`, {
    headers: { "X-Vault-Token": rootToken },
  });
  if (answer.status !== 200) {
    throw new Error(
      `The scratch OpenBao refused to read the transit key ${name}, with status ${answer.status}. Read its logs, then retry.`,
    );
  }
  const body = (await answer.json()) as {
    data?: {
      latest_version?: number;
      keys?: Record<string, { public_key?: string }>;
    };
  };
  const version = body.data?.latest_version;
  const publicKey =
    version === undefined
      ? undefined
      : body.data?.keys?.[String(version)]?.public_key;
  if (typeof version !== "number" || typeof publicKey !== "string") {
    throw new Error(
      `The scratch OpenBao read of the transit key ${name} returned no latest version and public key. Read its logs, then retry.`,
    );
  }
  return { version, publicKey };
}

async function signDigest(
  address: string,
  name: string,
  manifest: string,
): Promise<{ keyVersion: number; signature: string }> {
  const digest = sha256(manifest);
  const answer = await fetch(`${address}/v1/${MOUNT}/sign/${name}/sha2-256`, {
    method: "POST",
    headers: { "X-Vault-Token": rootToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      input: Buffer.from(digest, "utf8").toString("base64"),
    }),
  });
  if (answer.status !== 200) {
    throw new Error(
      `The scratch OpenBao refused to sign with the transit key ${name}, with status ${answer.status}. Read its logs, then retry.`,
    );
  }
  const body = (await answer.json()) as { data?: { signature?: string } };
  const text = body.data?.signature;
  const match =
    typeof text === "string"
      ? /^vault:v([0-9]+):([A-Za-z0-9+/]+={0,2})$/.exec(text)
      : null;
  if (match === null) {
    throw new Error(
      `The scratch OpenBao answered the signing request with an unexpected signature for ${name}. Read its logs, then retry.`,
    );
  }
  return { keyVersion: Number(match[1]), signature: match[2]! };
}

function transportFor(address: string): typeof fetch {
  const wrapped = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    let url: string;
    if (typeof input === "string") {
      url = input;
    } else if (input instanceof URL) {
      url = input.href;
    } else {
      url = input.url;
    }
    if (url === `${address}/v1/auth/kubernetes/login`) {
      return new Response(
        JSON.stringify({ auth: { client_token: rootToken } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url === `${address}/v1/${MOUNT}/sign/${KEY}/sha2-256`) {
      return await fetch(url, init);
    }
    throw new Error(`unexpected request to ${url}`);
  };
  return wrapped as typeof fetch;
}

async function refusesRsaKey(address: string): Promise<void> {
  await createKey(address, RSA_KEY, "rsa-2048");
  const { version, publicKey } = await readPublicKey(address, RSA_KEY);
  const signed = await signDigest(address, RSA_KEY, MANIFEST);
  const keys: SigningKeyList = {
    vps: [{ name: RSA_KEY, version, publicKey }],
  };
  expect(() =>
    verifySignedManifest(
      {
        key: OBJECT,
        bytes: MANIFEST,
        signature: JSON.stringify({
          keyName: RSA_KEY,
          keyVersion: signed.keyVersion,
          manifestSha256: sha256(MANIFEST),
          signature: signed.signature,
        }),
      },
      "vps",
      keys,
    ),
  ).toThrow(
    `the public key of ${RSA_KEY} version ${version} in the signing key list of vps is not an EC P-256 public key: its key type is rsa and its curve is none; fix its entry in tools/kore/src/cluster/backup-signing-keys.ts, then run the restore again`,
  );
}

describe.runIf(process.env["KORE_CHECK_BACKUP_SIGNING_OPENBAO"] === "1")(
  "the backup dump signer against a scratch OpenBao of the pinned image",
  () => {
    let bao: ScratchBao | undefined;

    beforeAll(async () => {
      bao = await startBao();
      try {
        await mountTransit(bao.address);
        await createKey(bao.address, KEY, "ecdsa-p256");
      } catch (error) {
        const id = bao.id;
        const failure = await stopAfterFailure(id, error);
        bao = undefined;
        throw failure;
      }
    }, 180_000);

    afterAll(async () => {
      if (bao !== undefined) {
        await stopBao(bao.id);
      }
    });

    test("the real store signs the manifest digest with the EC P-256 key and the restore verifier accepts it", async () => {
      const active = bao!;
      const signer = openbaoDumpSigner(
        active.address,
        async () => JWT,
        transportFor(active.address),
      );
      const signature = await signer(MANIFEST);
      const { version, publicKey } = await readPublicKey(active.address, KEY);
      expect(signature.keyName).toBe(KEY);
      expect(signature.keyVersion).toBe(version);
      expect(signature.manifestSha256).toBe(sha256(MANIFEST));
      const keys: SigningKeyList = {
        vps: [{ name: KEY, version, publicKey }],
      };
      expect(() =>
        verifySignedManifest(
          {
            key: OBJECT,
            bytes: MANIFEST,
            signature: JSON.stringify(signature),
          },
          "vps",
          keys,
        ),
      ).not.toThrow();
    });

    test("an RSA key on the same mount is refused as not an EC P-256 key", async () => {
      await refusesRsaKey(bao!.address);
    });
  },
);
