import { execFile } from "node:child_process";
import { chmod, writeFile } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const run = promisify(execFile);
const name = "ate-golden-store";
const host = `${name}.ate-system.svc`;
export const key = "writerkey";
export const secret = ["writer", "secret", "of", "this", "test"].join("-");

interface Container {
  name: string;
  image: string;
  command: string[];
  args?: string[];
  lifecycle?: { postStart: { exec: { command: string[] } } };
  readinessProbe: { httpGet?: { path: string } };
  resources: { limits: { memory: string } };
  securityContext: {
    allowPrivilegeEscalation: boolean;
    readOnlyRootFilesystem: boolean;
    capabilities: { drop: string[] };
  };
}

interface Pod {
  securityContext: {
    runAsUser: number;
    runAsGroup: number;
    sysctls?: { name: string; value: string }[];
  };
  containers: Container[];
}

interface Workload {
  kind: string;
  metadata: { name: string };
  spec: { template: { spec: Pod } };
}

export interface Running {
  store: string;
  forwarder: string;
  ip: string;
  pod: Pod;
}

async function renderedPod(values: string[]): Promise<Pod> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    join(await findRoot(), "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    ...values,
  ]);
  const set = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Workload | null)
    .find(
      (manifest) =>
        manifest?.kind === "StatefulSet" && manifest.metadata.name === name,
    )!;
  return set.spec.template.spec;
}

function sandboxed(pod: Pod, container: Container): string[] {
  const { securityContext: own, resources } = container;
  const memory = resources.limits.memory.replace(/Mi$/, "m");
  return [
    "--user",
    `${pod.securityContext.runAsUser}:${pod.securityContext.runAsGroup}`,
    ...(own.readOnlyRootFilesystem ? ["--read-only"] : []),
    ...own.capabilities.drop.flatMap((capability) => [
      "--cap-drop",
      capability,
    ]),
    ...(own.allowPrivilegeEscalation
      ? []
      : ["--security-opt", "no-new-privileges"]),
    "--memory",
    memory,
    "--memory-swap",
    memory,
  ];
}

export async function identities(dir: string, verbs: string[]) {
  const file = join(dir, `${verbs.join("-")}.json`);
  await writeFile(
    file,
    JSON.stringify({
      identities: [
        {
          name: "writer",
          credentials: [{ accessKey: key, secretKey: secret }],
          actions: verbs.map((verb) => `${verb}:ate-golden`),
        },
      ],
    }),
  );
  await chmod(file, 0o644);
  return file;
}

async function addressOf(container: string): Promise<string> {
  const { stdout } = await run("docker", [
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    container,
  ]);
  return stdout.trim();
}

export async function start(
  id: string,
  rights: string,
  values: string[] = [],
): Promise<Running> {
  const pod = await renderedPod(values);
  const [main, relay] = pod.containers as [Container, Container];
  const store = `${id}-store`;
  const forwarder = `${id}-forwarder`;
  const [program, ...rest] = main.command;
  await run("docker", [
    "run",
    "-d",
    "--name",
    store,
    ...sandboxed(pod, main),
    ...(pod.securityContext.sysctls ?? []).flatMap((sysctl) => [
      "--sysctl",
      `${sysctl.name}=${sysctl.value}`,
    ]),
    "--tmpfs",
    "/tmp",
    "--tmpfs",
    "/data:uid=1000,gid=1000",
    "-v",
    `${rights}:/cfg/s3.json:ro`,
    "--entrypoint",
    program!,
    main.image,
    ...rest,
    ...main.args!,
  ]);
  const ip = await addressOf(store);
  const [relayProgram, ...relayRest] = relay.command;
  await run("docker", [
    "run",
    "-d",
    "--name",
    forwarder,
    "--network",
    `container:${store}`,
    ...sandboxed(pod, relay),
    "-e",
    `POD_IP=${ip}`,
    "--entrypoint",
    relayProgram!,
    relay.image,
    ...relayRest,
  ]);
  await run("docker", [
    "exec",
    store,
    ...main.lifecycle!.postStart.exec.command,
  ]);
  const health = `http://${ip}:8333${relay.readinessProbe.httpGet!.path}`;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if ((await fetch(health).catch(() => null))?.ok) {
      return { store, forwarder, ip, pod };
    }
    await sleep(1000);
  }
  throw new Error(
    `The forwarder did not answer ${health} in 60 seconds. Read docker logs ${forwarder}.`,
  );
}

export async function status(
  ip: string,
  path: string,
  options: string[] = [],
  signature: string | null = `${key}:${secret}`,
  output = "/dev/null",
): Promise<string> {
  const { stdout } = await run("curl", [
    "-s",
    "-o",
    output,
    "-w",
    "%{http_code}",
    "--max-time",
    "60",
    "--connect-to",
    `${host}:8333:${ip}:8333`,
    ...(signature
      ? ["--aws-sigv4", "aws:amz:us-east-1:s3", "--user", signature]
      : []),
    ...options,
    `http://${host}:8333${path}`,
  ]);
  return stdout;
}

export function reachable(ip: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: ip, port });
    socket.setTimeout(2000);
    for (const event of ["error", "timeout"]) {
      socket.once(event, () => {
        socket.destroy();
        resolve(false);
      });
    }
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
  });
}

export function held(ip: string) {
  const socket: Socket = connect({ host: ip, port: 8333 });
  const opened = Date.now();
  let closedAfter: number | undefined;
  socket.on("error", () => {});
  socket.on("data", () => {});
  socket.once("close", () => {
    closedAfter = Date.now() - opened;
  });
  return { socket, closedAfter: () => closedAfter };
}
