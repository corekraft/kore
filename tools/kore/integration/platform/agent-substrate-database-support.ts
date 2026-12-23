import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import {
  certificates,
  fill,
  host,
} from "./agent-substrate-database-certificates-support.js";
import { run } from "./agent-substrate-store-support.js";

interface Container {
  image: string;
  command?: string[];
  args?: string[];
  env?: { name: string; value: string }[];
  lifecycle?: { postStart: { exec: { command: string[] } } };
  readinessProbe?: { exec: { command: string[] } };
  livenessProbe?: { exec: { command: string[] } };
  resources: { limits: { memory: string } };
  securityContext: {
    runAsUser?: number;
    capabilities: { drop: string[]; add?: string[] };
    allowPrivilegeEscalation: boolean;
  };
}

export interface Database {
  id: string;
  dir: string;
  ip: string;
  setUpTheServerThatStays: boolean;
  server: Container;
  reloader: Container;
}

const volumes = ["socket", "data", "server", "ca", "clients"] as const;

async function rendered() {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    join(await findRoot(), "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
  ]);
  return parseAllDocuments(stdout).flatMap((document) => document.toJS() ?? []);
}

async function manifests() {
  const all = (await rendered()) as {
    kind: string;
    metadata: { name: string };
    data: Record<string, string>;
    spec: {
      template: {
        spec: { initContainers: Container[]; containers: Container[] };
      };
    };
  }[];
  const named = (kind: string, name: string) =>
    all.find((m) => m.kind === kind && m.metadata.name === name)!;
  const pod = named("StatefulSet", "postgres").spec.template.spec;
  return {
    server: pod.containers[0]!,
    reloader: pod.initContainers[0]!,
    files: {
      config: named("ConfigMap", "postgres-config").data,
      setup: named("ConfigMap", "postgres-setup").data,
    },
  };
}

function sandboxed(container: Container): string[] {
  const { securityContext: own, resources } = container;
  const memory = resources.limits.memory.replace(/Mi$/, "m");
  return [
    ...(own.runAsUser ? ["--user", `${own.runAsUser}:70`] : []),
    ...own.capabilities.drop.flatMap((c) => ["--cap-drop", c]),
    ...(own.capabilities.add ?? []).flatMap((c) => ["--cap-add", c]),
    ...(own.allowPrivilegeEscalation
      ? []
      : ["--security-opt", "no-new-privileges"]),
    "--memory",
    memory,
    "--memory-swap",
    memory,
    ...(container.env ?? []).flatMap((e) => ["-e", `${e.name}=${e.value}`]),
  ];
}

async function writeFiles(
  dir: string,
  files: Record<string, Record<string, string>>,
) {
  for (const [folder, data] of Object.entries(files)) {
    await mkdir(join(dir, folder));
    await chmod(join(dir, folder), 0o755);
    for (const [name, content] of Object.entries(data)) {
      await writeFile(join(dir, folder, name), content);
      await chmod(join(dir, folder, name), 0o644);
    }
  }
  await writeFile(join(dir, "slow.sh"), "sleep 8\n");
  await chmod(join(dir, "slow.sh"), 0o644);
}

export async function startDatabase(
  id: string,
  dir: string,
): Promise<Database> {
  const { server, reloader, files } = await manifests();
  await certificates(dir);
  await writeFiles(dir, files);
  await fill({ id, dir }, server.image);
  const shared = [
    "-v",
    `${dir}/config:/etc/postgresql:ro`,
    "-v",
    `${id}-server:/run/servicedns.podcert.ate.dev:ro`,
    "-v",
    `${id}-ca:/run/postgres.podcert.ate.dev:ro`,
    "-v",
    `${id}-socket:/var/run/postgresql`,
  ];
  await run("docker", [
    "run",
    "-d",
    "--name",
    `${id}-postgres`,
    ...sandboxed(server),
    ...shared,
    "-v",
    `${dir}/setup:/etc/substrate-setup:ro`,
    "-v",
    `${id}-data:/var/lib/postgresql/data`,
    "-v",
    `${dir}/slow.sh:/docker-entrypoint-initdb.d/slow.sh:ro`,
    server.image,
    ...server.args!,
  ]);
  await postStart(id, server);
  const setUpTheServerThatStays = await serverIsOpen(id);
  const [program, ...rest] = reloader.command!;
  await run("docker", [
    "run",
    "-d",
    "--name",
    `${id}-reloader`,
    ...sandboxed(reloader),
    ...shared,
    "--entrypoint",
    program!,
    reloader.image,
    ...rest,
  ]);
  const { stdout } = await run("docker", [
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    `${id}-postgres`,
  ]);
  const ip = stdout.trim();
  return { id, dir, ip, setUpTheServerThatStays, server, reloader };
}

export async function serverIsOpen(id: string): Promise<boolean> {
  const { stdout } = await run("docker", [
    "exec",
    `${id}-postgres`,
    "sh",
    "-c",
    "nc -z 127.0.0.1 5432; echo $?",
  ]);
  const status = stdout.trim();
  if (status === "0" || status === "1") {
    return status === "0";
  }
  throw new Error(
    `nc in ${id}-postgres ended with status ${status}, so the port was not asked. Run \`docker logs ${id}-postgres\` to see the server.`,
  );
}

export async function postStart(id: string, server: Container) {
  await run("docker", [
    "exec",
    `${id}-postgres`,
    ...server.lifecycle!.postStart.exec.command,
  ]);
}

export async function query(
  database: Database,
  user: string,
  sql: string,
  certificate: string | null = user,
): Promise<string> {
  const identity = certificate
    ? `sslcert=/clients/${certificate}.pem sslkey=/clients/${certificate}.pem`
    : "";
  const connection = `host=${host} hostaddr=${database.ip} dbname=atepg user=${user} sslmode=verify-full sslrootcert=/clients/ca.pem ${identity}`;
  return run("docker", [
    "run",
    "--rm",
    "-v",
    `${database.id}-clients:/clients:ro`,
    "--entrypoint",
    "psql",
    database.server.image,
    connection,
    "-v",
    "ON_ERROR_STOP=1",
    "-qAtc",
    sql,
  ]).then(
    ({ stdout }) => stdout.trim(),
    (error: { code?: unknown; stderr: string }) => {
      if (error.code !== 1 && error.code !== 2) {
        throw error;
      }
      return /(FATAL|ERROR): +(.*)/.exec(error.stderr)?.[2] ?? error.stderr;
    },
  );
}

export async function logged(container: string, text: string) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const { stdout } = await run("docker", ["logs", container]);
    if (stdout.includes(text)) {
      return true;
    }
    await sleep(1000);
  }
  return false;
}

export async function removeDatabase(id: string) {
  for (const container of ["reloader", "postgres"]) {
    await run("docker", ["rm", "-f", "-v", `${id}-${container}`]);
  }
  for (const volume of volumes) {
    await run("docker", ["volume", "rm", "-f", `${id}-${volume}`]);
  }
}
