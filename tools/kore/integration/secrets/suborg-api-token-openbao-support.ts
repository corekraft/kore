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
  try {
    const { stdout: published } = await run("docker", ["port", id, "8200"]);
    const port = published.split("\n")[0]?.split(":").pop() ?? "";
    const address = `http://127.0.0.1:${port}`;
    await waitHealthy(address);
    await mountKeyValue(address);
    return { id, address };
  } catch (error) {
    throw await stopAfterFailure(id, error);
  }
}

export interface ScratchContainer {
  logs: (id: string) => Promise<string>;
  stop: (id: string) => Promise<void>;
}

const dockerContainer: ScratchContainer = {
  logs: dockerLogs,
  stop: stopBao,
};

async function dockerLogs(id: string): Promise<string> {
  const { stdout, stderr } = await run("docker", ["logs", id]);
  return `${stdout}${stderr}`;
}

export async function stopAfterFailure(
  id: string,
  error: unknown,
  container: ScratchContainer = dockerContainer,
): Promise<Error> {
  const logs = await container
    .logs(id)
    .catch(
      (logError: unknown) => `The logs could not be read: ${textOf(logError)}`,
    );
  const stopNote = await container.stop(id).then(
    () => "",
    (stopError: unknown) =>
      `The container did not stop: ${textOf(stopError)}. Stop it by id with docker stop ${id}.`,
  );
  const safeLogs = logs.split(rootToken).join("[root token removed]");
  return new Error(
    [
      textOf(error),
      `Logs of container ${id}, with the root token removed:`,
      safeLogs.trimEnd(),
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
  throw healthTimeoutError();
}

export function healthTimeoutError(): Error {
  return new Error(
    "The scratch OpenBao did not answer its health check in 60 seconds. Read the container logs in this error, then retry.",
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
