import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { openBaoSecretStore } from "../../src/security/index.js";

const run = promisify(execFile);

export const image =
  "quay.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";
export const mount = "kore-suborgs";
export const rootToken = ["made", "up", "root"].join("-");
export const tokenValue = ["made", "up", "token", "value"].join("-");
export const otherValue = ["made", "up", "other", "value"].join("-");

export interface ScratchBao {
  id: string;
  address: string;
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
  const { stdout: published } = await run("docker", ["port", id, "8200"]);
  const port = published.split("\n")[0]?.split(":").pop() ?? "";
  const address = `http://127.0.0.1:${port}`;
  await waitHealthy(address, id);
  await mountKeyValue(address);
  return { id, address };
}

async function waitHealthy(address: string, id: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const answer = await fetch(`${address}/v1/sys/health`).catch(() => null);
    if (answer?.status === 200) {
      return;
    }
    await sleep(1000);
  }
  throw new Error(
    `The scratch OpenBao did not answer its health check in 60 seconds. Read docker logs ${id}, then retry.`,
  );
}

async function mountKeyValue(address: string): Promise<void> {
  const answer = await fetch(`${address}/v1/sys/mounts/${mount}`, {
    method: "POST",
    headers: { "X-Vault-Token": rootToken, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "kv", options: { version: "2" } }),
  });
  if (answer.status !== 204) {
    throw new Error(
      `The scratch OpenBao refused to mount ${mount}, with status ${answer.status}. Read its logs, then retry.`,
    );
  }
}

export async function subkeysBody(address: string, path: string) {
  const answer = await fetch(`${address}/v1/${mount}/subkeys/${path}`, {
    headers: { "X-Vault-Token": rootToken },
  });
  return { status: answer.status, body: await answer.text() };
}

export function storeAt(address: string) {
  return openBaoSecretStore({
    address,
    token: () => rootToken,
    flagOn: () => true,
    mount,
  });
}

export async function stopBao(id: string): Promise<void> {
  await run("docker", ["stop", id]);
}
