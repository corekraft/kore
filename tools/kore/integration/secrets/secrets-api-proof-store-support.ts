import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import {
  keycloakTokenVerifier,
  noFirstValueFacts,
  openBaoConfigPath,
  openBaoImage,
  openBaoServerConfig,
  proofAudience,
  proofIssuer,
  proofMapping,
  refusesEveryRestorableBackup,
  secretsListener,
  type ProofKeys,
  type ServerOptions,
  type Transport,
} from "../../src/security/index.js";
import {
  serviceAccountJwt,
  startKubernetesStandIn,
  type KubernetesStandIn,
} from "./secrets-api-proof-stand-in-support.js";

export { startKubernetesStandIn, type KubernetesStandIn };

export interface ScratchStore {
  address: string;
  caCert: string;
  caKey: string;
  cat: (path: string) => Promise<string>;
  stop: () => Promise<void>;
}

export interface ApiServer {
  address: string;
  close: () => Promise<void>;
}

function run(
  command: string,
  args: readonly string[],
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error) {
          reject(error);
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function textOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function tempRoot(): string {
  return process.env["TMPDIR"] ?? process.env["KORE_HOST_ROOT"] ?? "/tmp";
}

export function madeUpValue(label: string): string {
  return `made-up-${label}-${randomBytes(8).toString("hex")}`;
}

async function waitHealthy(address: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const answer = await fetch(`${address}/v1/sys/health`).catch(() => null);
    if (answer?.status === 200) {
      return;
    }
    await pause(1000);
  }
  throw new Error(
    `The scratch OpenBao at ${address} did not answer its health check in 60 seconds. Read its container logs with docker logs and check the server configuration openbao.hcl.`,
  );
}

async function stopContainer(
  id: string,
  configDir: string,
  rootToken: string,
  error: unknown,
): Promise<Error> {
  const logs = await run("docker", ["logs", id]).then(
    ({ stdout, stderr }) => `${stdout}${stderr}`,
    (logError: unknown) => `The logs could not be read: ${textOf(logError)}`,
  );
  const stopNote = await run("docker", ["stop", id]).then(
    () => "",
    (stopError: unknown) =>
      `The container did not stop: ${textOf(stopError)}. Stop it by id with docker stop ${id}.`,
  );
  await rm(configDir, { recursive: true, force: true });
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

async function prepareScratchConfig(
  configDir: string,
): Promise<{ caCert: string; caKey: string }> {
  await chmod(configDir, 0o755);
  await writeFile(join(configDir, "openbao.hcl"), openBaoServerConfig(), {
    mode: 0o644,
  });
  const certPath = join(configDir, "stand-in-ca.crt");
  const keyPath = join(configDir, "stand-in-ca.key");
  await run("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    keyPath,
    "-out",
    certPath,
    "-days",
    "1",
    "-subj",
    "/CN=host.docker.internal",
    "-addext",
    "subjectAltName=DNS:host.docker.internal",
  ]);
  return {
    caCert: await readFile(certPath, "utf8"),
    caKey: await readFile(keyPath, "utf8"),
  };
}

export async function startScratchStore(
  rootToken: string,
): Promise<ScratchStore> {
  const configDir = await mkdtemp(join(tempRoot(), "kore-openbao-config-"));
  const { caCert, caKey } = await prepareScratchConfig(configDir);
  const args = [
    "run",
    "-d",
    "--rm",
    "-p",
    "127.0.0.1::8200",
    "--add-host",
    "host.docker.internal:host-gateway",
    "-e",
    `BAO_DEV_ROOT_TOKEN_ID=${rootToken}`,
    "-e",
    "BAO_DEV_LISTEN_ADDRESS=0.0.0.0:8200",
    "-v",
    `${configDir}:/etc/openbao:ro`,
    openBaoImage,
    "server",
    "-dev",
    `-config=${openBaoConfigPath}`,
  ];
  const { stdout } = await run("docker", args);
  const id = stdout.trim();
  try {
    const published = await run("docker", ["port", id, "8200"]);
    const port = published.stdout.split("\n")[0]?.split(":").pop() ?? "";
    const address = `http://127.0.0.1:${port}`;
    await waitHealthy(address);
    return {
      address,
      caCert,
      caKey,
      cat: async (path) => {
        const result = await run("docker", ["exec", id, "cat", path]);
        return result.stdout;
      },
      stop: async () => {
        await run("docker", ["stop", id]).catch(() => undefined);
        await rm(configDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    throw await stopContainer(id, configDir, rootToken, error);
  }
}

export async function startSecretsApi(input: {
  openBaoAddress: string;
  namespace: string;
  keys: ProofKeys;
  transport: Transport;
}): Promise<ApiServer> {
  const serviceAccountToken = serviceAccountJwt(input.namespace);
  const options: ServerOptions = {
    verifier: keycloakTokenVerifier({
      issuer: proofIssuer,
      audience: proofAudience,
      keys: async () => input.keys.jwks.keys as never,
      now: () => Math.floor(Date.now() / 1000),
      mapping: proofMapping,
      log: () => undefined,
    }),
    openBaoAddress: input.openBaoAddress,
    readServiceAccountToken: async () => serviceAccountToken,
    transport: input.transport,
    openApiDocument: {},
    flagOn: () => true,
    madeUpValues: () => true,
    firstValue: noFirstValueFacts,
    restorableBackup: refusesEveryRestorableBackup,
    log: () => undefined,
    maxBodyBytes: 65536,
  };
  const listener = secretsListener(options);
  const server = createServer((req, res) => {
    void listener(req, res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    address: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
