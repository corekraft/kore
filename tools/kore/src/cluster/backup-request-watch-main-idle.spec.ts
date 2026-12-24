import { get } from "node:http";
import { connect, createServer, type AddressInfo } from "node:net";
import { expect, test, vi } from "vitest";
import {
  watchRequestsUntilStopped,
  type StopSource,
} from "./backup-request-watch-main.js";

const idleBeatMilliseconds = 30_000;

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((done) => server.close(() => done()));
  return port;
}

async function listeningOn(port: number): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const open = await new Promise<boolean>((done) => {
      const socket = connect(port, "127.0.0.1", () => {
        socket.end();
        done(true);
      });
      socket.on("error", () => done(false));
    });
    if (open) {
      return;
    }
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error(`no probe server listens on port ${port}`);
}

function statusOf(port: number, path: string): Promise<number> {
  return new Promise((done) => {
    const outgoing = get({ host: "127.0.0.1", port, path }, (response) => {
      response.resume();
      done(response.statusCode ?? 0);
    });
    outgoing.on("error", () => done(0));
  });
}

test("with KORE_WATCH_REQUESTS off, the watcher beats on its idle interval, so /readyz and /livez answer 200 after it", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  const listeners = new Map<string, () => void>();
  const source: StopSource = {
    once: (event, listener) => {
      listeners.set(event, listener);
    },
  };
  const port = await freePort();
  try {
    const running = watchRequestsUntilStopped(
      {
        KUBERNETES_SERVICE_HOST: "127.0.0.1",
        KORE_BACKUP_DATABASES: "[]",
        KORE_WATCH_REQUESTS: "off",
        KORE_WATCH_PROBE_PORT: String(port),
      },
      source,
    );
    await listeningOn(port);
    await new Promise((done) => setTimeout(done, 20));
    expect(await statusOf(port, "/readyz")).toBe(503);

    vi.advanceTimersByTime(idleBeatMilliseconds);

    expect(await statusOf(port, "/readyz")).toBe(200);
    expect(await statusOf(port, "/livez")).toBe(200);
    listeners.get("SIGTERM")!();
    await running;
  } finally {
    vi.useRealTimers();
  }
});
