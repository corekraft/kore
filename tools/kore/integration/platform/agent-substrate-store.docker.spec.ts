import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const name = "ate-golden-store";
const host = `${name}.ate-system.svc`;
const key = "writerkey";
const secret = ["writer", "secret", "of", "this", "test"].join("-");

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

interface Running {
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
    .map((document) => document.toJS() as Record<string, never> | null)
    .find((manifest) => manifest?.["kind"] === "StatefulSet")!;
  return (set as unknown as { spec: { template: { spec: Pod } } }).spec.template
    .spec;
}

function sandboxed(pod: Pod, container: Container): string[] {
  const { securityContext: own, resources } = container;
  const memory = resources.limits.memory.replace(/Mi$/, "m");
  return [
    "--user",
    `${pod.securityContext.runAsUser}:${pod.securityContext.runAsGroup}`,
    ...(own.readOnlyRootFilesystem ? ["--read-only"] : []),
    ...own.capabilities.drop.flatMap((capability) => ["--cap-drop", capability]),
    ...(own.allowPrivilegeEscalation
      ? []
      : ["--security-opt", "no-new-privileges"]),
    "--memory",
    memory,
    "--memory-swap",
    memory,
  ];
}

async function identities(dir: string, verbs: string[]) {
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

async function start(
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
  const { stdout } = await run("docker", [
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    store,
  ]);
  const ip = stdout.trim();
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

async function status(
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

function reachable(ip: string, port: number): Promise<boolean> {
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

function held(ip: string) {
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

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_STORE"] === "1")(
  "the store of the golden snapshots behind its forwarder, with no network policy",
  () => {
    const id = `substrate-store-${process.pid}`;
    let dir: string;
    let open: Running;
    let limited: Running;

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), "substrate-store-"));
      await chmod(dir, 0o755);
      open = await start(
        `${id}-open`,
        await identities(dir, ["Read", "List", "Write", "Tagging"]),
      );
      limited = await start(
        `${id}-limited`,
        await identities(dir, ["Read", "List", "Tagging"]),
        [
          "--set",
          "store.maxConnections=4",
          "--set",
          "store.connectionSeconds=5",
        ],
      );
    }, 300_000);

    afterAll(async () => {
      for (const pair of ["open", "limited"]) {
        await run("docker", [
          "rm",
          "-f",
          "-v",
          `${id}-${pair}-forwarder`,
          `${id}-${pair}-store`,
        ]).catch(() => {});
      }
      await rm(dir, { recursive: true, force: true });
    });

    test("listens beyond loopback only on the S3 port at the address of its pod", async () => {
      const { stdout } = await run("docker", [
        "exec",
        open.store,
        "netstat",
        "-ltn",
      ]);
      const listening = stdout
        .split("\n")
        .map((line) => line.split(/\s+/)[3] ?? "")
        .filter((at) => at.includes(":") && !at.startsWith("127."));
      expect(listening).toEqual([`${open.ip}:8333`]);
    });

    test("answers another host on the S3 port and on no other port of the store", async () => {
      const ports = [8333, 18333, 8888, 18888, 9333, 19333, 8080, 18080];
      const answered = [];
      for (const port of ports) {
        if (await reachable(open.ip, port)) answered.push(port);
      }
      expect(answered).toEqual([8333]);
    });

    test("stores and returns an object for a signed request that names the Service", async () => {
      const sent = join(dir, "sent");
      const received = join(dir, "received");
      await writeFile(sent, Buffer.alloc(64 * 1024 * 1024, "golden"));
      expect(await status(open.ip, "/ate-golden/x", ["-T", sent])).toBe("200");
      expect(
        await status(
          open.ip,
          "/ate-golden/x",
          [],
          `${key}:${secret}`,
          received,
        ),
      ).toBe("200");
      expect((await readFile(received)).equals(await readFile(sent))).toBe(true);
    }, 120_000);

    test("refuses a request with no signature, also one that says it comes from loopback", async () => {
      const forwarded = ["-H", "X-Forwarded-For: 127.0.0.1"];
      expect([
        await status(open.ip, "/ate-golden/x", [], null),
        await status(open.ip, "/ate-golden/x", forwarded, null),
        await status(
          open.ip,
          "/ate-golden/y",
          ["-X", "PUT", "--data-binary", "y"],
          null,
        ),
      ]).toEqual(["403", "403", "403"]);
    });

    test("refuses a wrong key", async () => {
      expect(
        await status(open.ip, "/ate-golden/x", [], `${key}:not-the-secret`),
      ).toBe("403");
    });

    test("refuses a put while the identities are the closed ones", async () => {
      expect(
        await status(limited.ip, "/ate-golden/x", [
          "-X",
          "PUT",
          "--data-binary",
          "x",
        ]),
      ).toBe("403");
    });

    test("ends a connection that sends half a request after the time limit", async () => {
      const half = held(limited.ip);
      half.socket.write("GET /ate-golden/x HTTP/1.1\r\n");
      await sleep(3000);
      expect(half.closedAfter()).toBeUndefined();
      await sleep(5000);
      expect(half.closedAfter()).toBeLessThan(8000);
    }, 30_000);

    test("closes a connection above the limit, says why, and accepts again when one ends", async () => {
      await sleep(2000);
      for (let request = 0; request < 12; request += 1) {
        expect(await status(limited.ip, "/healthz", [], null)).toBe("200");
      }
      await sleep(2000);
      const connections = [];
      for (let index = 0; index < 5; index += 1) {
        connections.push(held(limited.ip));
        await sleep(200);
      }
      await sleep(500);
      expect(connections.map((c) => c.closedAfter() === undefined)).toEqual([
        true,
        true,
        true,
        true,
        false,
      ]);
      const { stderr } = await run("docker", ["logs", limited.forwarder]);
      expect(stderr).toContain(
        "The forwarder of the store closed a new connection, because 4 are open. Wait for one to end, or raise store.maxConnections.",
      );
      await sleep(7000);
      expect(await status(limited.ip, "/healthz", [], null)).toBe("200");
    }, 60_000);

    test("holds as many slow downloads as it accepts inside its memory limit", async () => {
      const object = join(dir, "object");
      await writeFile(object, Buffer.alloc(32 * 1024 * 1024, "golden"));
      expect(await status(open.ip, "/ate-golden/slow", ["-T", object])).toBe(
        "200",
      );
      const downloads = Array.from({ length: 64 }, () =>
        status(open.ip, "/ate-golden/slow", [
          "--limit-rate",
          "200k",
          "--max-time",
          "20",
        ]).catch(() => "stopped"),
      );
      await sleep(10_000);
      const { stdout: relaying } = await run("docker", [
        "exec",
        open.forwarder,
        "pidof",
        "nc",
      ]);
      const { stdout: state } = await run("docker", [
        "inspect",
        "-f",
        "{{.State.Running}} {{.State.OOMKilled}} {{.RestartCount}}",
        open.forwarder,
      ]);
      await Promise.all(downloads);
      expect(relaying.trim().split(" ")).toHaveLength(65);
      expect(state.trim()).toBe("true false 0");
    }, 90_000);

    test("stops the forwarder alone when its listener dies, so that only the forwarder restarts", async () => {
      await run("docker", [
        "exec",
        limited.forwarder,
        "sh",
        "-c",
        "kill $(cat /proc/1/task/1/children)",
      ]);
      const { stdout: code } = await run("docker", ["wait", limited.forwarder]);
      const { stdout: running } = await run("docker", [
        "inspect",
        "-f",
        "{{.State.Running}}",
        limited.store,
      ]);
      expect(Number(code.trim())).not.toBe(0);
      expect(running.trim()).toBe("true");
    }, 30_000);
  },
);
