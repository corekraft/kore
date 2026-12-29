import { fork, type ChildProcess } from "node:child_process";
import { createServer, get, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";

const watcherMain = resolve("src/cluster/backup-request-watch-main.ts");
const childPreload = resolve(
  "integration/contracts/platform-releases/backup-watcher-child-support.ts",
);

const requestsPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const freshnessPath =
  "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness";
const serviceAccountToken = [
  "watcher",
  "service",
  "account",
  "credential",
].join("-");

export interface FakeApi {
  port: number;
  hold: () => void;
  release: () => void;
  serveFreshnessRecord: (record: { database: string; time: string }) => void;
  failFreshnessRead: () => void;
  hangFreshnessRead: () => void;
  closedFreshnessReads: () => number;
  close: () => Promise<void>;
}

export interface ProbeAnswer {
  status: number;
  body: string;
}

export interface Watcher {
  probePort: number;
  advanceClock: (milliseconds: number) => void;
  stop: () => Promise<void>;
}

export async function startFakeApi(): Promise<FakeApi> {
  let holding = false;
  let hangingFreshness = false;
  let closedFreshnessReads = 0;
  let freshness = { status: 404, body: "" };
  const held: ServerResponse[] = [];
  const answer = (response: ServerResponse) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ items: [] }));
  };
  const server = createServer((request, response) => {
    request.resume();
    if (request.headers.authorization !== `Bearer ${serviceAccountToken}`) {
      response.writeHead(401).end();
    } else if (request.method === "GET" && request.url === freshnessPath) {
      if (hangingFreshness) {
        response.on("close", () => (closedFreshnessReads += 1));
        return;
      }
      response.writeHead(freshness.status, {
        "content-type": "application/json",
      });
      response.end(freshness.body);
    } else if (request.method !== "GET" || request.url !== requestsPath) {
      response.writeHead(404).end();
    } else if (holding) {
      held.push(response);
    } else {
      answer(response);
    }
  });
  const port = await listenOnFreePort(server);
  return {
    port,
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      held.splice(0).forEach(answer);
    },
    serveFreshnessRecord: ({ database, time }) => {
      const record = {
        database,
        manifestDigest: "sha256:abc",
        sizeBytes: 10,
        time,
      };
      freshness = {
        status: 200,
        body: JSON.stringify({
          data: { [database]: JSON.stringify(record) },
        }),
      };
    },
    failFreshnessRead: () => {
      freshness = { status: 500, body: "etcd timeout" };
    },
    hangFreshnessRead: () => {
      hangingFreshness = true;
    },
    closedFreshnessReads: () => closedFreshnessReads,
    close: () =>
      new Promise((done) => {
        held.splice(0).forEach((response) => response.destroy());
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

export async function freePort(): Promise<number> {
  const server = createServer();
  const port = await listenOnFreePort(server);
  await new Promise((done) => server.close(done));
  return port;
}

function listenOnFreePort(server: Server): Promise<number> {
  return new Promise((done) => {
    server.listen(0, "127.0.0.1", () => {
      done((server.address() as AddressInfo).port);
    });
  });
}

export function startWatcher(apiPort: number, probePort: number): Watcher {
  const child: ChildProcess = fork(watcherMain, [], {
    execArgv: ["--import", childPreload],
    env: {
      PATH: process.env.PATH,
      KUBERNETES_SERVICE_HOST: "127.0.0.1",
      KUBERNETES_SERVICE_PORT: String(apiPort),
      KORE_WATCH_PROBE_PORT: String(probePort),
      KORE_FLAG_BACKUP_REQUEST_HOOK: "on",
      KORE_BACKUP_DATABASES: '["leads"]',
      KORE_TEST_SERVICE_ACCOUNT_TOKEN: serviceAccountToken,
    },
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  return {
    probePort,
    advanceClock: (milliseconds) => {
      child.send({ shiftMilliseconds: milliseconds });
    },
    stop: () =>
      new Promise((done) => {
        if (child.exitCode !== null) {
          done();
          return;
        }
        child.once("exit", () => done());
        child.kill("SIGKILL");
      }),
  };
}

export function probeStatus(port: number, path: string): Promise<number> {
  return new Promise((done) => {
    const outgoing = get({ host: "127.0.0.1", port, path }, (response) => {
      response.resume();
      done(response.statusCode ?? 0);
    });
    outgoing.on("error", () => done(0));
    outgoing.setTimeout(2_000, () => outgoing.destroy());
  });
}

function probeAnswer(
  port: number,
  path: string,
  idleMilliseconds = 2_000,
): Promise<ProbeAnswer> {
  return new Promise((done) => {
    const outgoing = get({ host: "127.0.0.1", port, path }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        body += chunk;
      });
      response.on("end", () =>
        done({ status: response.statusCode ?? 0, body }),
      );
    });
    outgoing.on("error", () => done({ status: 0, body: "" }));
    outgoing.setTimeout(idleMilliseconds, () => outgoing.destroy());
  });
}

export async function probeWithin(
  port: number,
  path: string,
  wanted: number,
  milliseconds: number,
): Promise<ProbeAnswer> {
  const deadline = Date.now() + milliseconds;
  let answer = await probeAnswer(port, path, milliseconds);
  while (answer.status !== wanted && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 50));
    answer = await probeAnswer(port, path, milliseconds);
  }
  return answer;
}

export async function statusWithin(
  port: number,
  path: string,
  wanted: number,
  milliseconds: number,
): Promise<number> {
  const deadline = Date.now() + milliseconds;
  let status = await probeStatus(port, path);
  while (status !== wanted && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 50));
    status = await probeStatus(port, path);
  }
  return status;
}
