import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  held,
  identities,
  key,
  reachable,
  run,
  secret,
  start,
  status,
  type Running,
} from "./agent-substrate-store-support.js";

interface Stores {
  dir: string;
  open: Running;
  limited: Running;
}

function itsOneOpenPort(stores: Stores) {
  test("listens beyond loopback only on the S3 port at the address of its pod", async () => {
    const { stdout } = await run("docker", [
      "exec",
      stores.open.store,
      "netstat",
      "-ltn",
    ]);
    const listening = stdout
      .split("\n")
      .map((line) => line.split(/\s+/)[3] ?? "")
      .filter((at) => at.includes(":") && !at.startsWith("127."));
    expect(listening).toEqual([`${stores.open.ip}:8333`]);
  });

  test("answers another host on the S3 port and on no other port of the store", async () => {
    const ports = [8333, 18333, 8888, 18888, 9333, 19333, 8080, 18080];
    const answered = [];
    for (const port of ports) {
      if (await reachable(stores.open.ip, port)) {
        answered.push(port);
      }
    }
    expect(answered).toEqual([8333]);
  });
}

function itsAccessControl(stores: Stores) {
  test("stores and returns an object for a signed request that names the Service", async () => {
    const sent = join(stores.dir, "sent");
    const received = join(stores.dir, "received");
    await writeFile(sent, Buffer.alloc(64 * 1024 * 1024, "golden"));
    expect(await status(stores.open.ip, "/ate-golden/x", ["-T", sent])).toBe(
      "200",
    );
    expect(
      await status(
        stores.open.ip,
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
      await status(stores.open.ip, "/ate-golden/x", [], null),
      await status(stores.open.ip, "/ate-golden/x", forwarded, null),
      await status(
        stores.open.ip,
        "/ate-golden/y",
        ["-X", "PUT", "--data-binary", "y"],
        null,
      ),
    ]).toEqual(["403", "403", "403"]);
  });

  test("refuses a wrong key", async () => {
    expect(
      await status(
        stores.open.ip,
        "/ate-golden/x",
        [],
        `${key}:not-the-secret`,
      ),
    ).toBe("403");
  });
}

const listed = (ip: string) => status(ip, "/ate-golden?list-type=2");

const written = (ip: string) =>
  status(ip, "/ate-golden/switch", ["-X", "PUT", "--data-binary", "x"]);

function itsWriteSwitch(stores: Stores) {
  test("lets the writer list the bucket and refuses its put while the identities are the closed ones", async () => {
    const answers = [
      await listed(stores.limited.ip),
      await written(stores.limited.ip),
    ];

    expect(answers).toEqual(["200", "403"]);
  });

  test("lets the writer list the bucket and put while the identities are the open ones", async () => {
    const answers = [
      await listed(stores.open.ip),
      await written(stores.open.ip),
    ];

    expect(answers).toEqual(["200", "200"]);
  });
}

function itsConnectionBounds(stores: Stores) {
  test("ends a connection that sends half a request after the time limit", async () => {
    const half = held(stores.limited.ip);
    half.socket.write("GET /ate-golden/x HTTP/1.1\r\n");
    await sleep(3000);
    expect(half.closedAfter()).toBeUndefined();
    await sleep(5000);
    expect(half.closedAfter()).toBeLessThan(8000);
  }, 30_000);

  test("closes a connection above the limit, says why, and accepts again when one ends", async () => {
    await sleep(2000);
    for (let request = 0; request < 12; request += 1) {
      expect(await status(stores.limited.ip, "/healthz", [], null)).toBe("200");
    }
    await sleep(2000);
    const connections = [];
    for (let index = 0; index < 5; index += 1) {
      connections.push(held(stores.limited.ip));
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
    const { stderr } = await run("docker", ["logs", stores.limited.forwarder]);
    expect(stderr).toContain(
      "The forwarder of the store closed a new connection, because 4 are open. Wait for one to end, or raise store.maxConnections.",
    );
    await sleep(7000);
    expect(await status(stores.limited.ip, "/healthz", [], null)).toBe("200");
  }, 60_000);
}

function itsResources(stores: Stores) {
  test("holds as many slow downloads as it accepts inside its memory limit", async () => {
    const object = join(stores.dir, "object");
    await writeFile(object, Buffer.alloc(32 * 1024 * 1024, "golden"));
    expect(
      await status(stores.open.ip, "/ate-golden/slow", ["-T", object]),
    ).toBe("200");
    const downloads = Array.from({ length: 64 }, () =>
      status(stores.open.ip, "/ate-golden/slow", [
        "--limit-rate",
        "200k",
        "--max-time",
        "20",
      ]).catch(() => "stopped"),
    );
    await sleep(10_000);
    const { stdout: relaying } = await run("docker", [
      "exec",
      stores.open.forwarder,
      "pidof",
      "nc",
    ]);
    const { stdout: state } = await run("docker", [
      "inspect",
      "-f",
      "{{.State.Running}} {{.State.OOMKilled}} {{.RestartCount}}",
      stores.open.forwarder,
    ]);
    await Promise.all(downloads);
    expect(relaying.trim().split(" ")).toHaveLength(65);
    expect(state.trim()).toBe("true false 0");
  }, 90_000);

  test("stops the forwarder alone when its listener dies, so that only the forwarder restarts", async () => {
    await run("docker", [
      "exec",
      stores.limited.forwarder,
      "sh",
      "-c",
      "kill $(cat /proc/1/task/1/children)",
    ]);
    const { stdout: code } = await run("docker", [
      "wait",
      stores.limited.forwarder,
    ]);
    const { stdout: running } = await run("docker", [
      "inspect",
      "-f",
      "{{.State.Running}}",
      stores.limited.store,
    ]);
    expect(Number(code.trim())).not.toBe(0);
    expect(running.trim()).toBe("true");
  }, 30_000);
}

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_STORE"] === "1")(
  "the store of the golden snapshots behind its forwarder, with no network policy",
  () => {
    const id = `substrate-store-${process.pid}`;
    const stores = {} as Stores;

    beforeAll(async () => {
      stores.dir = await mkdtemp(join(tmpdir(), "substrate-store-"));
      await chmod(stores.dir, 0o755);
      stores.open = await start(
        `${id}-open`,
        await identities(stores.dir, ["Read", "List", "Write", "Tagging"]),
      );
      stores.limited = await start(
        `${id}-limited`,
        await identities(stores.dir, ["Read", "List"]),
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
      await rm(stores.dir, { recursive: true, force: true });
    });

    itsOneOpenPort(stores);
    itsAccessControl(stores);
    itsWriteSwitch(stores);
    itsConnectionBounds(stores);
    itsResources(stores);
  },
);
