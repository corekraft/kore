import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createServer, connect, type Socket } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, expect, test } from "vitest";
import type { Repository } from "../../src/config/index.js";
import {
  CommandError,
  ProcessRunner,
  type RunOptions,
  type Runner,
  type RunResult,
} from "../../src/runtime/index.js";
import {
  ChainActions,
  type ChainDeps,
  type StepResult,
} from "../../src/platform/openbao-local-chain-actions.js";
import { chainSteps } from "../../src/platform/openbao-local-chain-steps.js";
import { chainLogin } from "../../src/platform/openbao-local-chain-login.js";
import {
  applyCredentialStack,
  applySecretsApi,
  applyVault,
} from "../../src/platform/openbao-local-chain-stacks.js";
import { ProofCalls } from "../../src/platform/openbao-local-login-calls.js";
import { nodeFiles } from "../../src/platform/openbao-local-login-live.js";
import type { ApplyDeps } from "../../src/platform/openbao-local-chain-apply.js";
import { repoRoot } from "../../src/security/openbao-bootstrap-removal-fixtures.js";
import {
  auditLines as readAuditLines,
  type Exec,
} from "./openbao-audit-lines-support.js";

const run = promisify(execFile);
const dockerFile: Exec = (file, args, options) => run(file, [...args], options);
const image =
  "quay.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";
const nodeImageRepository = "mcr.microsoft.com/playwright";
const auditPath = "/openbao/audit/audit.log";
const registration = /^service_registration "kubernetes" \{\}\n?/m;
const localLoginPath =
  "infra/environments/local/values/openbao-operator-login.yaml";
const stackNames = ["openbao-vault", "credential-provider", "secrets-api"];

const standinScript = [
  'const fs = require("node:fs");',
  'const https = require("node:https");',
  'const claimsOf = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));',
  'https.createServer({ key: fs.readFileSync("/standin/tls.key"), cert: fs.readFileSync("/standin/tls.pem") }, (req, res) => {',
  '  let body = "";',
  '  req.on("data", (chunk) => { body += chunk; });',
  '  req.on("end", () => {',
  "    console.log(`request ${req.method} ${req.url} with ${body.length} bytes`);",
  '    if (req.method !== "POST" || req.url !== "/apis/authentication.k8s.io/v1/tokenreviews") { console.log("answer 404"); res.writeHead(404).end(); return; }',
  "    const claims = claimsOf(JSON.parse(body).spec.token);",
  '    const answer = { apiVersion: "authentication.k8s.io/v1", kind: "TokenReview", status: { authenticated: true, user: { username: claims.sub, uid: claims["kubernetes.io"].serviceaccount.uid }, audiences: claims.aud } };',
  "    console.log(`answer 201 authenticated for ${claims.sub}`);",
  '    res.writeHead(201, { "content-type": "application/json" });',
  "    res.end(JSON.stringify(answer));",
  "  });",
  "}).listen(443);",
].join("\n");

const cluster = {
  accounts: new Set<string>(),
  namespaces: new Set<string>(),
  container: "",
  standin: "",
  network: "",
  address: "",
  dir: "",
};

function ok(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function argAfter(args: readonly string[], word: string): string {
  return args[args.indexOf(word) + 1] ?? "";
}

function alreadyExists(args: readonly string[], what: string): CommandError {
  return new CommandError("kubectl", args, {
    stdout: "",
    stderr: `Error from server (AlreadyExists): ${what} already exists`,
    code: 1,
  });
}

function jwtFor(
  serviceAccount: string,
  namespaceName: string,
  audience: string,
): string {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    sub: `system:serviceaccount:${namespaceName}:${serviceAccount}`,
    aud: [audience],
    "kubernetes.io": {
      namespace: namespaceName,
      serviceaccount: { name: serviceAccount, uid: randomUUID() },
    },
  };
  return [
    encode({ alg: "RS256", typ: "JWT" }),
    encode(claims),
    "unsigned",
  ].join(".");
}

function execIn(name: string, script: string, input = ""): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["exec", "-i", name, "sh", "-c", script]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
    child.stdin.end(input);
  });
}

async function podExec(script: string, input: string): Promise<RunResult> {
  const result = await execIn(cluster.container, script, input);
  if (result.code !== 0) {
    throw new CommandError("kubectl", ["exec"], result);
  }
  return result;
}

function tokenFor(args: readonly string[]): RunResult {
  const serviceAccount = argAfter(args, "token");
  const namespaceName = argAfter(args, "--namespace");
  if (!cluster.accounts.has(`${namespaceName}/${serviceAccount}`)) {
    throw new CommandError("kubectl", args, {
      stdout: "",
      stderr: `Error from server (NotFound): serviceaccounts "${serviceAccount}" not found`,
      code: 1,
    });
  }
  return ok(
    `${jwtFor(serviceAccount, namespaceName, argAfter(args, "--audience"))}\n`,
  );
}

function accountCommand(args: readonly string[]): RunResult {
  const name = argAfter(args, "serviceaccount");
  const key = `${argAfter(args, "--namespace")}/${name}`;
  if (args.includes("create")) {
    if (cluster.accounts.has(key)) {
      throw alreadyExists(args, `serviceaccounts "${name}"`);
    }
    cluster.accounts.add(key);
    return ok("");
  }
  if (args.includes("delete")) {
    cluster.accounts.delete(key);
    return ok("");
  }
  return ok(cluster.accounts.has(key) ? `serviceaccount/${name}\n` : "");
}

function namespaceCommand(args: readonly string[]): RunResult {
  const name = argAfter(args, "namespace");
  if (cluster.namespaces.has(name)) {
    throw alreadyExists(args, `namespaces "${name}"`);
  }
  cluster.namespaces.add(name);
  return ok("");
}

function forwardPort(
  args: readonly string[],
  signal?: AbortSignal,
): Promise<RunResult> {
  const port = Number((args.at(-1) ?? "").split(":")[0]);
  const target = new URL(cluster.address);
  return new Promise((resolve, reject) => {
    const sockets = new Set<Socket>();
    const server = createServer((client) => {
      const upstream = connect(Number(target.port), target.hostname);
      sockets.add(client);
      sockets.add(upstream);
      const drop = (): void => {
        client.destroy();
        upstream.destroy();
      };
      client.on("error", drop);
      upstream.on("error", drop);
      client.pipe(upstream);
      upstream.pipe(client);
    });
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      signal?.addEventListener(
        "abort",
        () => {
          for (const socket of sockets) {
            socket.destroy();
          }
          server.close();
          resolve(ok(""));
        },
        { once: true },
      );
    });
  });
}

async function kubectlStub(
  args: readonly string[],
  input: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  if (args.includes("port-forward")) {
    return forwardPort(args, signal);
  }
  if (args.includes("exec")) {
    return podExec(args.at(-1) ?? "", input);
  }
  if (args.includes("configmap")) {
    return ok(await readFile(join(cluster.dir, "ca", "ca.pem"), "utf8"));
  }
  if (args.includes("token")) {
    return tokenFor(args);
  }
  if (args.includes("namespace")) {
    return namespaceCommand(args);
  }
  if (args.includes("serviceaccount")) {
    return accountCommand(args);
  }
  throw new Error(
    `The chain sent kubectl ${args.join(" ")}, which the container stub does not answer. Add its answer to the stub before the test runs.`,
  );
}

function withoutKubeconfig(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env ?? process.env).filter(
      ([key]) => !key.startsWith("KUBE"),
    ),
  );
}

const processRunner = new ProcessRunner();
let secondPlanOutput = "";
const runner: Runner = {
  run: async (
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> => {
    if (command === "kubectl") {
      return kubectlStub(args, options?.input ?? "", options?.signal);
    }
    const env = withoutKubeconfig(options?.env);
    if (command === "tofu") {
      try {
        const result = await processRunner.run(
          "mise",
          ["exec", "--", "tofu", ...args],
          {
            ...options,
            cwd: repoRoot,
            env,
          },
        );
        if (args.includes("-detailed-exitcode")) {
          secondPlanOutput = planChangeLines(result.stdout);
        }
        return result;
      } catch (error) {
        if (
          args.includes("-detailed-exitcode") &&
          error instanceof CommandError
        ) {
          secondPlanOutput = planChangeLines(error.result.stdout);
        }
        throw error;
      }
    }
    return processRunner.run(command, args, { ...options, env });
  },
};

const repository = {
  root: repoRoot,
  environment: {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-kore-local",
    features: { openbao: true },
    componentValues: { openbao: [localLoginPath] },
  },
} as unknown as Repository;

async function localServerConfig(): Promise<string> {
  const values = JSON.parse(
    await readFile(join(repoRoot, localLoginPath), "utf8"),
  ) as {
    server?: { ha?: { raft?: { config?: string } } };
  };
  const config = values.server?.ha?.raft?.config ?? "";
  assert.match(
    config,
    registration,
    "the local operator login names the registration block",
  );
  assert.match(
    config,
    /seal "static"/,
    "the local operator login names the static seal",
  );
  assert.match(
    config,
    /cluster_name = "kore-local"/,
    "the local operator login names kore-local",
  );
  return config.replace(registration, "");
}

function initializePaths(config: string): string[] {
  return [
    ...config.matchAll(
      /initialize "[^"]+" \{\s+request "[^"]+" \{\s+operation = "update"\s+path = "([^"]+)"/g,
    ),
  ].map((match) => match[1] ?? "");
}

async function makeTls(dir: string): Promise<void> {
  const key = [
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
  ];
  await mkdir(join(dir, "ca"), { recursive: true });
  await mkdir(join(dir, "standin"), { recursive: true });
  await run("openssl", [
    "req",
    "-x509",
    ...key,
    "-keyout",
    join(dir, "ca.key"),
    "-out",
    join(dir, "ca", "ca.pem"),
    "-days",
    "2",
    "-subj",
    "/CN=kore-chain-store-calls-ca",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "keyUsage=critical,keyCertSign",
  ]);
  await run("openssl", [
    "req",
    ...key,
    "-keyout",
    join(dir, "standin", "tls.key"),
    "-out",
    join(dir, "standin", "tls.csr"),
    "-subj",
    "/CN=kubernetes.default.svc",
  ]);
  const extension = join(dir, "leaf.cnf");
  await writeFile(
    extension,
    "subjectAltName=DNS:kubernetes.default.svc\nbasicConstraints=CA:FALSE\n",
  );
  await run("openssl", [
    "x509",
    "-req",
    "-in",
    join(dir, "standin", "tls.csr"),
    "-CA",
    join(dir, "ca", "ca.pem"),
    "-CAkey",
    join(dir, "ca.key"),
    "-set_serial",
    "1",
    "-out",
    join(dir, "standin", "tls.pem"),
    "-days",
    "2",
    "-extfile",
    extension,
  ]);
  await writeFile(join(dir, "standin", "server.js"), standinScript);
}

async function until<T>(
  check: () => Promise<T | undefined>,
  timeoutMs: number,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() >= deadline) {
      return undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

let lastHealthAnswer = "no answer yet";

async function storeHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${cluster.address}/v1/sys/health`);
    lastHealthAnswer = `status ${response.status}`;
    return response.status === 200;
  } catch (error) {
    lastHealthAnswer = error instanceof Error ? error.message : String(error);
    return false;
  }
}

async function logLines(name: string): Promise<string> {
  const { stdout, stderr } = await run("docker", [
    "logs",
    "--tail",
    "200",
    name,
  ]).catch((error: unknown) => ({ stdout: String(error), stderr: "" }));
  return `${stdout}${stderr}`
    .split("\n")
    .map((line) => line.replace(/[A-Za-z0-9._-]{30,}/g, "<redacted>"))
    .filter((line) =>
      /error|fail|warn|panic|denied|kube|review|login|request|answer/i.test(
        line,
      ),
    )
    .slice(-40)
    .join("\n");
}

async function addressOf(name: string): Promise<string> {
  const { stdout } = await run("docker", [
    "inspect",
    "-f",
    `{{(index .NetworkSettings.Networks "${cluster.network}").IPAddress}}`,
    name,
  ]);
  return `http://${stdout.trim()}:8200`;
}

async function nodeImage(): Promise<string> {
  const { stdout } = await run("docker", [
    "images",
    "--format",
    "{{.ID}}",
    nodeImageRepository,
  ]);
  const id = stdout
    .split("\n")
    .find((line) => line.trim() !== "")
    ?.trim();
  if (id === undefined) {
    throw new Error(
      `No local image of ${nodeImageRepository} holds node for the token-review stand-in. Pull that image on the host, then run the test again.`,
    );
  }
  return id;
}

async function standinAccepts(): Promise<boolean> {
  const probe = [
    'const net = require("node:net");',
    'const socket = net.connect(443, "127.0.0.1", () => { socket.end(); process.exit(0); });',
    'socket.on("error", () => process.exit(1));',
    "setTimeout(() => process.exit(1), 2000);",
  ].join(" ");
  return run("docker", ["exec", cluster.standin, "node", "-e", probe])
    .then(() => true)
    .catch(() => false);
}

async function waitStandin(): Promise<void> {
  const accepted = await until(
    async () => ((await standinAccepts()) ? true : undefined),
    60_000,
  );
  if (accepted === undefined) {
    throw new Error(
      `The token-review stand-in did not accept a connection on 127.0.0.1:443. Its lines, without any token:\n${await logLines(cluster.standin)}`,
    );
  }
}

async function prepareFiles(config: string): Promise<void> {
  await mkdir(join(cluster.dir, "seal"), { recursive: true });
  await mkdir(join(cluster.dir, "data"), { recursive: true });
  await mkdir(join(cluster.dir, "audit"), { recursive: true });
  await chmod(join(cluster.dir, "data"), 0o777);
  await chmod(join(cluster.dir, "audit"), 0o777);
  for (const name of stackNames) {
    await mkdir(join(cluster.dir, "state", name), { recursive: true });
  }
  await writeFile(join(cluster.dir, "server.hcl"), config);
  const key = join(cluster.dir, "seal", "static-seal.key");
  await writeFile(key, randomBytes(32));
  await chmod(key, 0o644);
  await makeTls(cluster.dir);
}

async function startStore(): Promise<void> {
  const config = await localServerConfig();
  const suffix = randomBytes(3).toString("hex");
  cluster.container = `kore-chain-store-calls-${suffix}`;
  cluster.standin = `${cluster.container}-standin`;
  cluster.network = `${cluster.container}-net`;
  cluster.dir = join(
    repoRoot,
    ".kore",
    "tmp",
    "chain-store-calls",
    cluster.container,
  );
  await prepareFiles(config);
  await run("docker", ["network", "create", "--internal", cluster.network]);
  await run("docker", [
    "run",
    "-d",
    "--name",
    cluster.container,
    "--network",
    cluster.network,
    "--add-host",
    "kubernetes.default.svc:127.0.0.1",
    "-e",
    "BAO_API_ADDR=http://127.0.0.1:8200",
    "-e",
    "BAO_CLUSTER_ADDR=https://127.0.0.1:8201",
    "-e",
    "BAO_LOG_LEVEL=debug",
    "-e",
    "SSL_CERT_FILE=/openbao/ca/ca.pem",
    "-v",
    `${join(cluster.dir, "data")}:/openbao/data`,
    "-v",
    `${join(cluster.dir, "audit")}:/openbao/audit`,
    "-v",
    `${join(cluster.dir, "server.hcl")}:/openbao/userconfig/server.hcl:ro`,
    "-v",
    `${join(cluster.dir, "seal")}:/openbao/seal:ro`,
    "-v",
    `${join(cluster.dir, "ca")}:/openbao/ca:ro`,
    "-v",
    `${join(cluster.dir, "ca", "ca.pem")}:/var/run/secrets/kubernetes.io/serviceaccount/ca.crt:ro`,
    image,
    "server",
    "-config=/openbao/userconfig/server.hcl",
  ]);
  cluster.address = await addressOf(cluster.container);
  const ready = await until(
    async () => ((await storeHealthy()) ? true : undefined),
    240_000,
  );
  if (ready === undefined) {
    throw new Error(
      `The OpenBao store did not answer healthy in time. Its last answer on the health endpoint was: ${lastHealthAnswer}. Its error lines, without any token:\n${await logLines(cluster.container)}`,
    );
  }
  await run("docker", [
    "run",
    "-d",
    "--name",
    cluster.standin,
    "--network",
    `container:${cluster.container}`,
    "--user",
    "0:0",
    "-v",
    `${join(cluster.dir, "standin")}:/standin:ro`,
    await nodeImage(),
    "node",
    "/standin/server.js",
  ]);
  await waitStandin();
}

async function restartStore(): Promise<StepResult> {
  await run("docker", ["restart", cluster.container]);
  await run("docker", ["restart", cluster.standin]);
  await waitStandin();
  cluster.address = await addressOf(cluster.container);
  const opened = await until(
    async () => ((await storeHealthy()) ? true : undefined),
    300_000,
  );
  if (opened === undefined) {
    throw new Error(
      "the store stayed sealed or down for 5 minutes after the restart. Read the store's logs with docker logs, and check the seal key file.",
    );
  }
  const entries = Number(
    (
      await execIn(cluster.container, "ls -A /openbao/data | wc -l")
    ).stdout.trim(),
  );
  if (entries < 1) {
    throw new Error(
      `the storage did not keep its data: ${entries} entries after the restart.`,
    );
  }
  return {
    result: "restarted",
    message: `container restarted; opened again by itself; storage holds ${entries} entries`,
  };
}

function planChangeLines(plan: string): string {
  return plan
    .split("\n")
    .filter(
      (line) =>
        /^\s*(#|[-+~]|Plan:|No changes)/.test(line) && !/token/i.test(line),
    )
    .map((line) => line.replace(/[A-Za-z0-9._-]{30,}/g, "<redacted>"))
    .slice(0, 60)
    .join("\n");
}

async function auditDenials(): Promise<string> {
  const lines = await readAuditLines(
    dockerFile,
    cluster.container,
    auditPath,
  ).catch(() => [] as string[]);
  return lines
    .map(
      (line) =>
        JSON.parse(line) as {
          type?: string;
          error?: string;
          request?: { operation?: string; path?: string };
        },
    )
    .filter(
      (entry) =>
        entry.type === "response" &&
        typeof entry.error === "string" &&
        entry.error !== "",
    )
    .map(
      (entry) =>
        `${entry.request?.operation ?? "?"} ${entry.request?.path ?? "?"} -> ${entry.error}`,
    )
    .slice(-20)
    .join("\n");
}

async function tlsProbe(): Promise<string> {
  const { stdout, stderr } = await run("docker", [
    "run",
    "--rm",
    "--network",
    `container:${cluster.container}`,
    "--entrypoint",
    "sh",
    "-v",
    `${join(cluster.dir, "ca")}:/ca:ro`,
    await nodeImage(),
    "-c",
    "echo | openssl s_client -connect 127.0.0.1:443 -servername kubernetes.default.svc -CAfile /ca/ca.pem -verify_hostname kubernetes.default.svc 2>&1 | grep -E 'verify|error|subject' | head -20",
  ]).catch((error: unknown) => ({ stdout: String(error), stderr: "" }));
  return `${stdout}${stderr}`;
}

async function stopAll(): Promise<void> {
  const containers = [cluster.standin, cluster.container].filter(
    (name) => name !== "",
  );
  if (containers.length > 0) {
    await run("docker", ["rm", "-f", ...containers]).catch(() => undefined);
  }
  if (cluster.network !== "") {
    await run("docker", ["network", "rm", cluster.network]).catch(
      () => undefined,
    );
  }
  if (cluster.dir !== "") {
    await run("docker", [
      "run",
      "--rm",
      "--user",
      "0:0",
      "--network",
      "none",
      "--entrypoint",
      "sh",
      "-v",
      `${cluster.dir}:/work`,
      image,
      "-c",
      "rm -rf /work/data /work/audit /work/state",
    ]).catch(() => undefined);
    await rm(cluster.dir, { recursive: true, force: true });
  }
}

function stackDeps(): ApplyDeps {
  return {
    runner,
    calls: new ProofCalls(runner),
    root: repoRoot,
    stateRoot: join(cluster.dir, "state"),
    files: nodeFiles,
    print: (line) => {
      process.stdout.write(`${line}\n`);
    },
  };
}

const login = chainLogin(repository, runner);
const deps: ChainDeps = {
  installAndLogin: startStore,
  open: login.open,
  pause: login.pause,
  close: login.close,
  applyVault: (expectedName) => applyVault(stackDeps(), expectedName),
  applyCredential: () => applyCredentialStack(stackDeps()),
  applySecretsApi: () => applySecretsApi(stackDeps(), repository),
  restart: restartStore,
};
const actions = new ChainActions(deps);

for (const step of chainSteps) {
  test(`${step.name} gives ${step.expect}`, async () => {
    try {
      const outcome = await actions.run(step.action);
      expect(outcome.result).toBe(step.expect);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${message}\nStore error lines, without any token:\n${await logLines(cluster.container)}\nStand-in lines, without any token:\n${await logLines(cluster.standin)}\nDenied requests in the audit file (operation, path, error):\n${await auditDenials()}\nSecond plan, changed resources only (from the last detailed plan):\n${secondPlanOutput}`,
      );
    }
  }, 900_000);
}

test("the audit file holds each initialize request in the order the local server configuration names", async () => {
  const lines = await readAuditLines(dockerFile, cluster.container, auditPath);
  const requests = lines
    .map(
      (line) =>
        JSON.parse(line) as {
          type?: string;
          time?: string;
          request?: { operation?: string; path?: string };
        },
    )
    .filter((entry) => entry.type === "request")
    .map((entry) => ({
      operation: entry.request?.operation ?? "",
      path: entry.request?.path ?? "",
      time: entry.time ?? "",
    }));
  const expected = initializePaths(await localServerConfig());
  const initialize = requests.filter(
    (request) =>
      ["create", "update"].includes(request.operation) &&
      expected.includes(request.path),
  );
  const sequence = initialize
    .map((request) => `${request.time} ${request.path}`)
    .join("\n");
  expect(
    initialize.map((request) => request.path),
    `initialize requests with times:\n${sequence}`,
  ).toEqual(expected);
});

afterAll(async () => {
  await stopAll();
}, 120_000);
