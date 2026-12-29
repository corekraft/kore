import { randomBytes } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ProofCalls,
  nodeFiles,
  type ApplyDeps,
} from "../../src/platform/index.js";
import {
  cluster,
  execIn,
  image,
  run,
  stackNames,
  standinScript,
} from "./openbao-chain-store-calls-environment.js";
import {
  addressOf,
  lastHealthAnswer,
  localServerConfig,
  logLines,
  nodeImage,
  repoRoot,
  runner,
  storeHealthy,
  until,
  waitStandin,
} from "./openbao-chain-store-calls-support.js";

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

async function configureStore(): Promise<void> {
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
}

async function startContainer(): Promise<void> {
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
}

async function waitStoreHealthy(): Promise<void> {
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
}

async function startStandin(): Promise<void> {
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

async function startStore(): Promise<void> {
  const config = await localServerConfig();
  await configureStore();
  await prepareFiles(config);
  await startContainer();
  await waitStoreHealthy();
  await startStandin();
}

async function restartStore(): Promise<{
  result: string;
  message: string;
}> {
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

export { startStore, restartStore, stopAll, stackDeps };
