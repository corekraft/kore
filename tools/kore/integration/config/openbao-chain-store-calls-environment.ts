import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer, connect, type Socket } from "node:net";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CommandError, type RunResult } from "../../src/runtime/index.js";
import type { Exec } from "./openbao-audit-lines-support.js";

const run = promisify(execFile);
const dockerFile: Exec = (file, args, options) => run(file, [...args], options);
const image =
  "quay.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";
const nodeImageRepository = "mcr.microsoft.com/playwright";
const auditPath = "/openbao/audit/audit.log";
const registration = /^service_registration "kubernetes" \{\}\n?/m;
const localLoginPath =
  "infra/environments/local/values/openbao-operator-login.yaml";
const stackNames = [
  "openbao-vault",
  "credential-provider",
  "secrets-api",
  "made-up-role",
];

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
  calls: [] as string[],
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

function addNamespace(name: string): void {
  cluster.namespaces.add(name);
  cluster.accounts.add(`${name}/default`);
}

function namespaceCommand(args: readonly string[]): RunResult {
  const name = argAfter(args, "namespace");
  if (cluster.namespaces.has(name)) {
    throw alreadyExists(args, `namespaces "${name}"`);
  }
  addNamespace(name);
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

const freshNamespaces = [
  "default",
  "kube-node-lease",
  "kube-public",
  "kube-system",
];

export function freshCluster(): void {
  cluster.accounts.clear();
  cluster.namespaces.clear();
  cluster.calls.length = 0;
  for (const name of freshNamespaces) {
    addNamespace(name);
  }
}

export function installNamespace(name: string): void {
  addNamespace(name);
}

export function kubectlCalls(): string[] {
  return [...cluster.calls];
}

function scriptLabel(script: string): string {
  if (script.includes("auth disable bootstrap")) {
    return "<removal>";
  }
  if (script.includes("auth/kubernetes/login")) {
    return "<ordinary>";
  }
  if (script.includes("policy read kore-credential-provider")) {
    return "<bao policy read kore-credential-provider>";
  }
  if (script.includes("policy read bootstrap")) {
    return "<bao policy read bootstrap>";
  }
  if (script.includes("token revoke -self")) {
    return "<bao token revoke -self>";
  }
  if (script.includes("auth/bootstrap/login role=bootstrap jwt=-")) {
    return "<login>";
  }
  return "<unlabelled script>";
}

function describeCall(args: readonly string[]): string {
  if (args.includes("exec")) {
    return [...args.slice(0, -1), scriptLabel(args.at(-1) ?? "")].join(" ");
  }
  return args.join(" ");
}

async function kubectlStub(
  args: readonly string[],
  input: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  cluster.calls.push(describeCall(args));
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

export {
  run,
  dockerFile,
  image,
  nodeImageRepository,
  auditPath,
  registration,
  localLoginPath,
  stackNames,
  standinScript,
  cluster,
  execIn,
  kubectlStub,
};
