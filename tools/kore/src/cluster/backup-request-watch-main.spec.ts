import {
  connect,
  createServer as createNetServer,
  type AddressInfo,
} from "node:net";
import { expect, test, vi } from "vitest";
import type { Beat } from "./backup-request-watch-beat.js";
import { watchRequestsWithin } from "./backup-request-watch.js";
import {
  answerProbe,
  keepBeating,
  probePort,
  probeStatus,
  requestsWatchedOf,
  requireBackupRequestHook,
  type StopSource,
  watchRequestsUntilStopped,
} from "./backup-request-watch-main.js";

const refusalWhenUnset =
  'the request watcher refuses to serve, because KORE_FLAG_BACKUP_REQUEST_HOOK is not set, not "on": the platform-config chart sets it to on only in the watcher Deployment, while the flag backup-request-hook is on. Run the watcher from that Deployment, with database-backups and backup-request-hook on in the overlay';

vi.mock("./backup-request-watch-beat.js", () => ({
  createBeat: () => ({ beat: () => {}, beatWithin: () => false }),
}));

vi.mock("./backup-request-watch.js", () => ({
  watchRequestsWithin: vi.fn(async () => {}),
}));

function recordingSignals(): StopSource & { events: string[] } {
  const events: string[] = [];
  return {
    events,
    once: (event) => {
      events.push(event);
    },
  };
}

function beatAged(ageMilliseconds: number | undefined): Beat {
  return {
    beat: () => {},
    beatWithin: (milliseconds) =>
      ageMilliseconds !== undefined && ageMilliseconds <= milliseconds,
  };
}

async function freePort(): Promise<number> {
  const server = createNetServer();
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

interface WatcherRun {
  running: Promise<void>;
  finished: () => boolean;
  stop: () => void;
}

async function startWatcher(watch: string | undefined): Promise<WatcherRun> {
  const listeners = new Map<string, () => void>();
  const source: StopSource = {
    once: (event, listener) => {
      listeners.set(event, listener);
    },
  };
  const port = await freePort();
  const running = watchRequestsUntilStopped(
    {
      KUBERNETES_SERVICE_HOST: "127.0.0.1",
      KORE_BACKUP_DATABASES: "[]",
      KORE_WATCH_PROBE_PORT: String(port),
      KORE_FLAG_BACKUP_REQUEST_HOOK: watch === "off" ? "off" : "on",
      ...(watch === undefined ? {} : { KORE_WATCH_REQUESTS: watch }),
    },
    source,
  );
  let finished = false;
  void running.then(() => {
    finished = true;
  });
  await listeningOn(port);
  return {
    running,
    finished: () => finished,
    stop: () => listeners.get("SIGTERM")!(),
  };
}

test("listens for SIGTERM and SIGINT before it starts watching", async () => {
  const source = recordingSignals();

  await expect(watchRequestsUntilStopped({}, source)).rejects.toThrow();

  expect(source.events).toEqual(["SIGTERM", "SIGINT"]);
});

test("refuses to start outside the cluster, and names the watcher and the fix", async () => {
  await expect(
    watchRequestsUntilStopped({}, recordingSignals()),
  ).rejects.toThrow(
    "KUBERNETES_SERVICE_HOST is not set, so the request watcher cannot reach the API server: run the request watcher in a pod of the cluster, because Kubernetes sets that variable in every pod",
  );
});

test("serves when KORE_FLAG_BACKUP_REQUEST_HOOK is on, the value the chart sets while the flag is on", () => {
  expect(() =>
    requireBackupRequestHook({ KORE_FLAG_BACKUP_REQUEST_HOOK: "on" }),
  ).not.toThrow();
});

test("refuses to serve when KORE_FLAG_BACKUP_REQUEST_HOOK is not set, and names the variable, the flag and the fix", () => {
  expect(() => requireBackupRequestHook({})).toThrow(refusalWhenUnset);
});

test("refuses to serve when KORE_FLAG_BACKUP_REQUEST_HOOK is any value but on, and names the value it found", () => {
  expect(() =>
    requireBackupRequestHook({ KORE_FLAG_BACKUP_REQUEST_HOOK: "off" }),
  ).toThrow(
    'the request watcher refuses to serve, because KORE_FLAG_BACKUP_REQUEST_HOOK is "off", not "on": the platform-config chart sets it to on only in the watcher Deployment, while the flag backup-request-hook is on. Run the watcher from that Deployment, with database-backups and backup-request-hook on in the overlay',
  );
});

test("refuses to watch without the hook variable, once the cluster check has passed", async () => {
  await expect(
    watchRequestsUntilStopped(
      { KUBERNETES_SERVICE_HOST: "10.0.0.1" },
      recordingSignals(),
    ),
  ).rejects.toThrow(refusalWhenUnset);
});

test("refuses to watch when KORE_WATCH_REQUESTS is not set and KORE_FLAG_BACKUP_REQUEST_HOOK is off, because an unset switch means watch", async () => {
  await expect(
    watchRequestsUntilStopped(
      {
        KUBERNETES_SERVICE_HOST: "10.0.0.1",
        KORE_FLAG_BACKUP_REQUEST_HOOK: "off",
      },
      recordingSignals(),
    ),
  ).rejects.toThrow(
    'the request watcher refuses to serve, because KORE_FLAG_BACKUP_REQUEST_HOOK is "off", not "on": the platform-config chart sets it to on only in the watcher Deployment, while the flag backup-request-hook is on. Run the watcher from that Deployment, with database-backups and backup-request-hook on in the overlay',
  );
});

test("answers 200 on /readyz while the last beat is at most 120 seconds old", () => {
  expect(probeStatus(beatAged(120_000), "/readyz")).toBe(200);
});

test("answers 503 on /readyz once the last beat is older than 120 seconds, and still 200 on /livez", () => {
  const beat = beatAged(120_001);

  expect(probeStatus(beat, "/readyz")).toBe(503);
  expect(probeStatus(beat, "/livez")).toBe(200);
});

test("answers 503 on /livez once the last beat is older than 300 seconds", () => {
  expect(probeStatus(beatAged(300_001), "/livez")).toBe(503);
});

test("answers 503 on both routes before the first beat", () => {
  const beat = beatAged(undefined);

  expect(probeStatus(beat, "/readyz")).toBe(503);
  expect(probeStatus(beat, "/livez")).toBe(503);
});

test("answers 404 on any path other than /readyz and /livez", () => {
  expect(probeStatus(beatAged(0), "/healthz")).toBe(404);
  expect(probeStatus(beatAged(0), undefined)).toBe(404);
});

test("serves the probes on the port of KORE_WATCH_PROBE_PORT", () => {
  expect(probePort({ KORE_WATCH_PROBE_PORT: "9100" })).toBe(9100);
});

test("serves the probes on port 8081 when KORE_WATCH_PROBE_PORT is not set", () => {
  expect(probePort({})).toBe(8081);
});

test("refuses a KORE_WATCH_PROBE_PORT that is not a port number, and names the variable and the fix", () => {
  const message =
    'KORE_WATCH_PROBE_PORT is "eighty", which is not a port number from 1 to 65535: set it to a port number, or unset it to use port 8081';

  expect(() => probePort({ KORE_WATCH_PROBE_PORT: "eighty" })).toThrow(message);
  expect(() => probePort({ KORE_WATCH_PROBE_PORT: "70000" })).toThrow(
    'KORE_WATCH_PROBE_PORT is "70000", which is not a port number from 1 to 65535: set it to a port number, or unset it to use port 8081',
  );
});

test("answers 200 on /metrics with the text that the metrics reader returns", async () => {
  const text = 'kore_backup_expected{database="leads"} 1\n';

  await expect(
    answerProbe(beatAged(0), "/metrics", async () => text),
  ).resolves.toEqual({ status: 200, body: text });
});

test("answers 500 on /metrics and names the cause when the metrics cannot be read", async () => {
  const response = await answerProbe(beatAged(0), "/metrics", async () => {
    throw new Error(
      "reading the freshness record ConfigMap failed with HTTP 403",
    );
  });

  expect(response.status).toBe(500);
  expect(response.body).toContain("failed with HTTP 403");
});

test("reports a failed /metrics read to the log with the fix to make", async () => {
  const reports: string[] = [];

  await answerProbe(
    beatAged(0),
    "/metrics",
    async () => {
      throw new Error("the token file is missing");
    },
    (message) => reports.push(message),
  );

  expect(reports.join("\n")).toMatch(
    /cannot serve \/metrics: the token file is missing\. Fix the cause above/,
  );
});

test("watches requests while KORE_WATCH_REQUESTS is on, and when it is not set", async () => {
  for (const watch of ["on", undefined]) {
    vi.mocked(watchRequestsWithin).mockClear();
    vi.mocked(watchRequestsWithin).mockImplementation(
      (_env, signal) =>
        new Promise<void>((done) => {
          signal.addEventListener("abort", () => done());
        }),
    );

    const run = await startWatcher(watch);
    await vi.waitFor(() =>
      expect(watchRequestsWithin).toHaveBeenCalledTimes(1),
    );
    run.stop();
    await run.running;
  }
});

test("does not watch requests while KORE_WATCH_REQUESTS is off, and keeps running until it is stopped", async () => {
  vi.mocked(watchRequestsWithin).mockClear();
  const run = await startWatcher("off");

  await new Promise((done) => setTimeout(done, 50));
  expect(run.finished()).toBe(false);
  run.stop();
  await run.running;

  expect(watchRequestsWithin).not.toHaveBeenCalled();
});

test("reports that requests are watched when KORE_WATCH_REQUESTS is on or not set", () => {
  expect(requestsWatchedOf({ KORE_WATCH_REQUESTS: "on" })).toBe(true);
  expect(requestsWatchedOf({})).toBe(true);
});

test("reports that requests are not watched when KORE_WATCH_REQUESTS is off", () => {
  expect(requestsWatchedOf({ KORE_WATCH_REQUESTS: "off" })).toBe(false);
});

test("refuses a KORE_WATCH_REQUESTS that is neither on nor off, and names the two values", () => {
  expect(() => requestsWatchedOf({ KORE_WATCH_REQUESTS: "yes" })).toThrow(
    /KORE_WATCH_REQUESTS is "yes", which is neither on nor off/,
  );
});

test("beats every 30 seconds until it is aborted, while requests are not watched", async () => {
  vi.useFakeTimers();
  try {
    const beats = vi.fn();
    const abort = new AbortController();
    const idle = keepBeating(abort.signal, beats);

    await vi.advanceTimersByTimeAsync(90_000);
    abort.abort();
    await idle;

    expect(beats).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

test("returns at once, without beating, when the signal is already aborted", async () => {
  const abort = new AbortController();
  abort.abort();
  const beats = vi.fn();

  await keepBeating(abort.signal, beats);

  expect(beats).not.toHaveBeenCalled();
});

test("answers the probes without reading the metrics", async () => {
  const read = async (): Promise<string> => {
    throw new Error("the metrics must not be read on a probe");
  };

  await expect(answerProbe(beatAged(0), "/livez", read)).resolves.toEqual({
    status: 200,
    body: "",
  });
});
