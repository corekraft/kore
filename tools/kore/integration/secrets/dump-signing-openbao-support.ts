import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

const run = promisify(execFile);

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
export const policyFile = join(
  repoRoot,
  "infra/tofu/stacks/openbao-vault/dump-signing-policy.hcl",
);
export const scratchRoot = join(repoRoot, ".kore", "tmp");

export const image =
  "quay.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";
export const mount = "kore-backup-signing";
export const key = "backup-dump";
export const signPath = `${mount}/sign/${key}/sha2-256`;
export const jobPolicy = "kore-backup-dump-signing";
export const otherPolicy = "kore-other-identity";
export const rootToken = ["made", "up", "root"].join("-");
export const dumpDigest = createHash("sha256")
  .update(["made", "up", "dump"].join("-"))
  .digest();
export const otherDigest = createHash("sha256")
  .update(["made", "up", "other", "dump"].join("-"))
  .digest();

export interface ScratchBao {
  id: string;
  address: string;
}

export interface Reply {
  status: number;
  body: string;
}

export interface Request {
  method: string;
  path: string;
  token: string;
  payload?: unknown;
}

interface SignReply {
  data: { signature: string };
}

interface KeyReply {
  data: {
    latest_version: number;
    keys: Record<string, { public_key?: string }>;
  };
}

interface TokenReply {
  auth: { client_token: string };
}

export async function startBao(): Promise<ScratchBao> {
  const { stdout } = await run("docker", [
    "run",
    "-d",
    "--rm",
    "-p",
    "127.0.0.1::8200",
    "-e",
    `BAO_DEV_ROOT_TOKEN_ID=${rootToken}`,
    "-e",
    "BAO_DEV_LISTEN_ADDRESS=0.0.0.0:8200",
    image,
    "server",
    "-dev",
  ]);
  const id = stdout.trim();
  try {
    const { stdout: published } = await run("docker", ["port", id, "8200"]);
    const port = published.split("\n")[0]?.split(":").pop() ?? "";
    const address = `http://127.0.0.1:${port}`;
    await waitHealthy(address);
    return { id, address };
  } catch (error) {
    throw await stopAfterFailure(id, error);
  }
}

export async function stopBao(id: string): Promise<void> {
  await run("docker", ["stop", id]);
}

async function stopAfterFailure(id: string, error: unknown): Promise<Error> {
  const logs = await run("docker", ["logs", id]).then(
    ({ stdout, stderr }) => `${stdout}${stderr}`,
    (logError: unknown) => `The logs could not be read: ${textOf(logError)}`,
  );
  const stopNote = await stopBao(id).then(
    () => "",
    (stopError: unknown) =>
      `The container did not stop: ${textOf(stopError)}. Stop it by id with docker stop ${id}.`,
  );
  return new Error(
    [
      textOf(error),
      `Logs of container ${id}, with the root token removed:`,
      logs.split(rootToken).join("[root token removed]").trimEnd(),
      stopNote,
    ]
      .filter((line) => line !== "")
      .join("\n"),
    { cause: error },
  );
}

function textOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function waitHealthy(address: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const answer = await fetch(`${address}/v1/sys/health`).catch(() => null);
    if (answer?.status === 200) {
      return;
    }
    await sleep(1000);
  }
  throw new Error(
    "The scratch OpenBao did not answer its health check in 60 seconds. Read the container logs in this error, then retry.",
  );
}

export async function call(address: string, request: Request): Promise<Reply> {
  const init: RequestInit = {
    method: request.method,
    headers: {
      "X-Vault-Token": request.token,
      "Content-Type": "application/json",
    },
  };
  if (request.payload !== undefined) {
    init.body = JSON.stringify(request.payload);
  }
  const answer = await fetch(`${address}/v1/${request.path}`, init);
  return { status: answer.status, body: await answer.text() };
}

async function mustStatus(
  address: string,
  request: Request,
  expected: number,
): Promise<void> {
  const reply = await call(address, request);
  if (reply.status !== expected) {
    throw new Error(
      `The scratch OpenBao answered ${request.method} ${request.path} with status ${reply.status}, not ${expected}: ${reply.body}. Read its logs, then retry.`,
    );
  }
}

export async function seedStore(
  address: string,
  policyText: string,
): Promise<{ jobToken: string; otherToken: string }> {
  await mustStatus(
    address,
    { method: "POST", path: `sys/mounts/${mount}`, token: rootToken, payload: { type: "transit" } },
    204,
  );
  await mustStatus(
    address,
    {
      method: "POST",
      path: `${mount}/keys/${key}`,
      token: rootToken,
      payload: { type: "ecdsa-p256", exportable: false, allow_plaintext_backup: false },
    },
    200,
  );
  await mustStatus(
    address,
    { method: "PUT", path: `sys/policies/acl/${jobPolicy}`, token: rootToken, payload: { policy: policyText } },
    204,
  );
  await mustStatus(
    address,
    {
      method: "PUT",
      path: `sys/policies/acl/${otherPolicy}`,
      token: rootToken,
      payload: { policy: `path "${mount}/keys/${key}" {\n  capabilities = ["read"]\n}\n` },
    },
    204,
  );
  return {
    jobToken: await mintToken(address, jobPolicy),
    otherToken: await mintToken(address, otherPolicy),
  };
}

async function mintToken(address: string, policy: string): Promise<string> {
  const reply = await call(address, {
    method: "POST",
    path: "auth/token/create",
    token: rootToken,
    payload: { policies: [policy], no_default_policy: true, ttl: "60s" },
  });
  if (reply.status !== 200) {
    throw new Error(
      `The scratch OpenBao refused to mint a token with ${policy}, with status ${reply.status}. Read its logs, then retry.`,
    );
  }
  return (JSON.parse(reply.body) as TokenReply).auth.client_token;
}

export function signDigest(
  address: string,
  token: string,
  digest: Buffer,
): Promise<Reply> {
  return call(address, {
    method: "POST",
    path: signPath,
    token,
    payload: { input: digest.toString("base64"), prehashed: true },
  });
}

export function signatureOf(reply: Reply): string {
  return (JSON.parse(reply.body) as SignReply).data.signature;
}

export function exportKey(address: string, token: string): Promise<Reply> {
  return call(address, {
    method: "GET",
    path: `${mount}/export/signing-key/${key}/1`,
    token,
  });
}

export async function publicKeyOf(address: string): Promise<string> {
  const reply = await call(address, {
    method: "GET",
    path: `${mount}/keys/${key}`,
    token: rootToken,
  });
  if (reply.status !== 200) {
    throw new Error(
      `The scratch OpenBao answered the read of ${key} with status ${reply.status}. Read its logs, then retry.`,
    );
  }
  const parsed = JSON.parse(reply.body) as KeyReply;
  const publicKey =
    parsed.data.keys[String(parsed.data.latest_version)]?.public_key;
  if (publicKey === undefined) {
    throw new Error(
      `The scratch OpenBao returned no public key for ${key}. Read its logs, then retry.`,
    );
  }
  return publicKey;
}

export async function verifies(
  publicKey: string,
  signature: string,
  digest: Buffer,
): Promise<boolean> {
  const dir = await mkdtemp(join(scratchRoot, "dump-signing-"));
  try {
    const keyPath = join(dir, "public.pem");
    const sigPath = join(dir, "signature.der");
    const digestPath = join(dir, "digest.bin");
    await writeFile(keyPath, publicKey);
    await writeFile(
      sigPath,
      Buffer.from(signature.slice("vault:v1:".length), "base64"),
    );
    await writeFile(digestPath, digest);
    try {
      await run("openssl", [
        "pkeyutl",
        "-verify",
        "-pubin",
        "-inkey",
        keyPath,
        "-in",
        digestPath,
        "-sigfile",
        sigPath,
      ]);
      return true;
    } catch (error) {
      if ((error as { code?: unknown }).code === 1) {
        return false;
      }
      throw error;
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
