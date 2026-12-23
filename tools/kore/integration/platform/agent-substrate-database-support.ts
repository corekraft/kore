import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { run } from "./agent-substrate-store-support.js";

export const host = "postgres.ate-system.svc";
export const users = ["substrate_owner_user", "substrate_readwrite_user"];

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

async function openssl(dir: string, ...args: string[]) {
  await run("openssl", args, { cwd: dir });
}

async function certificates(dir: string) {
  const key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256"];
  for (const ca of ["ca", "other-ca"]) {
    await openssl(
      dir,
      ...["req", "-x509", ...key, "-nodes", "-subj", `/CN=${ca}`],
      ...["-days", "1", "-keyout", `${ca}.key`, "-out", `${ca}.pem`],
    );
  }
  await writeFile(join(dir, "san"), `subjectAltName=DNS:${host}\n`);
  const leaves = [
    [host, "ca"],
    ...[...users, "postgres"].map((name) => [name, "ca"]),
    ["stranger", "other-ca"],
  ];
  for (const [name, ca] of leaves as [string, string][]) {
    const subject = name === "stranger" ? users[1]! : name;
    await openssl(
      dir,
      ...["req", ...key, "-nodes", "-subj", `/CN=${subject}`],
      ...["-keyout", `${name}.key`, "-out", `${name}.csr`],
    );
    await openssl(
      dir,
      ...["x509", "-req", "-in", `${name}.csr`, "-days", "1"],
      ...["-CA", `${ca}.pem`, "-CAkey", `${ca}.key`, "-CAcreateserial"],
      ...["-extfile", "san", "-out", `${name}.pem`],
    );
  }
}

async function fill(database: { id: string; dir: string }, image: string) {
  const script = [
    "set -eu",
    `cat /in/${host}.pem /in/${host}.key > /server/credential-bundle.pem`,
    "cp /in/ca.pem /server/trust-bundle.pem",
    "cp /in/ca.pem /ca/trust-bundle.pem",
    "chown 0:70 /server/* && chmod 0640 /server/*",
    `for n in ${[...users, "postgres", "stranger"].join(" ")}; do cat /in/$n.pem /in/$n.key > /clients/$n.pem; done`,
    "cp /in/ca.pem /clients/ca.pem && chmod 0600 /clients/*",
    "chown 0:70 /socket && chmod 2775 /socket",
  ].join("\n");
  await run("docker", [
    "run",
    "--rm",
    "-v",
    `${database.dir}:/in:ro`,
    ...["server", "ca", "clients", "socket"].flatMap((volume) => [
      "-v",
      `${database.id}-${volume}:/${volume}`,
    ]),
    "--entrypoint",
    "sh",
    image,
    "-c",
    script,
  ]);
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
    ...["--memory", memory, "--memory-swap", memory],
    ...(container.env ?? []).flatMap((e) => ["-e", `${e.name}=${e.value}`]),
  ];
}

export async function startDatabase(
  id: string,
  dir: string,
): Promise<Database> {
  const { server, reloader, files } = await manifests();
  await certificates(dir);
  for (const [folder, data] of Object.entries(files)) {
    await mkdir(join(dir, folder));
    await chmod(join(dir, folder), 0o755);
    for (const [name, content] of Object.entries(data)) {
      await writeFile(join(dir, folder, name), content);
      await chmod(join(dir, folder, name), 0o644);
    }
  }
  await fill({ id, dir }, server.image);
  await writeFile(join(dir, "slow.sh"), "sleep 8\n");
  await chmod(join(dir, "slow.sh"), 0o644);
  const shared = [
    ...["-v", `${dir}/config:/etc/postgresql:ro`],
    ...["-v", `${id}-server:/run/servicedns.podcert.ate.dev:ro`],
    ...["-v", `${id}-ca:/run/postgres.podcert.ate.dev:ro`],
    ...["-v", `${id}-socket:/var/run/postgresql`],
  ];
  await run("docker", [
    ...["run", "-d", "--name", `${id}-postgres`, ...sandboxed(server)],
    ...shared,
    ...["-v", `${dir}/setup:/etc/substrate-setup:ro`],
    ...["-v", `${id}-data:/var/lib/postgresql/data`],
    ...["-v", `${dir}/slow.sh:/docker-entrypoint-initdb.d/slow.sh:ro`],
    server.image,
    ...server.args!,
  ]);
  await postStart(id, server);
  const setUpTheServerThatStays = await run("docker", [
    ...["exec", `${id}-postgres`, "nc", "-z", "127.0.0.1", "5432"],
  ]).then(
    () => true,
    () => false,
  );
  const [program, ...rest] = reloader.command!;
  await run("docker", [
    ...["run", "-d", "--name", `${id}-reloader`, ...sandboxed(reloader)],
    ...shared,
    ...["--entrypoint", program!, reloader.image, ...rest],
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
    ...["run", "--rm", "-v", `${database.id}-clients:/clients:ro`],
    ...["--entrypoint", "psql", database.server.image],
    ...[connection, "-v", "ON_ERROR_STOP=1", "-qAtc", sql],
  ]).then(
    ({ stdout }) => stdout.trim(),
    (error: { stderr: string }) =>
      /(FATAL|ERROR): +(.*)/.exec(error.stderr)?.[2] ?? error.stderr,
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
    await run("docker", ["rm", "-f", "-v", `${id}-${container}`]).catch(
      () => {},
    );
  }
  for (const volume of volumes) {
    await run("docker", ["volume", "rm", `${id}-${volume}`]).catch(() => {});
  }
}
