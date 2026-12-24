import { createServer, type Server } from "node:http";
import { inClusterApiRequest } from "./backup-freshness-api.js";
import {
  backupMetricsText,
  expectedDatabasesOf,
  readFreshnessRecords,
} from "./backup-freshness-metrics.js";
import { createBeat, type Beat } from "./backup-request-watch-beat.js";
import { watchRequestsWithin } from "./backup-request-watch.js";

export interface ProbeAnswer {
  status: number;
  body: string;
}

export interface StopSource {
  once: (event: "SIGINT" | "SIGTERM", listener: () => void) => unknown;
}

const defaultProbePort = 8081;
const readyLimitMilliseconds = 120_000;
const liveLimitMilliseconds = 300_000;
const metricsReadLimitMilliseconds = 5_000;

export function probeStatus(beat: Beat, path: string | undefined): number {
  if (path === "/readyz") {
    return beat.beatWithin(readyLimitMilliseconds) ? 200 : 503;
  }
  if (path === "/livez") {
    return beat.beatWithin(liveLimitMilliseconds) ? 200 : 503;
  }
  return 404;
}

export function probePort(env: NodeJS.ProcessEnv): number {
  const raw = env["KORE_WATCH_PROBE_PORT"];
  if (raw === undefined) {
    return defaultProbePort;
  }
  const port = /^\d+$/.test(raw) ? Number(raw) : 0;
  if (port < 1 || port > 65535) {
    throw new Error(
      `KORE_WATCH_PROBE_PORT is "${raw}", which is not a port number from 1 to 65535: set it to a port number, or unset it to use port ${defaultProbePort}`,
    );
  }
  return port;
}

function withReadLimit(read: Promise<string>): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      reject,
      metricsReadLimitMilliseconds,
      new Error(
        "the read of the freshness numbers did not finish within 5 seconds, so the Kubernetes API did not answer in time",
      ),
    );
  });
  return Promise.race([read, limit]).finally(() => clearTimeout(timer));
}

export async function answerProbe(
  beat: Beat,
  path: string | undefined,
  readMetrics: () => Promise<string>,
  report: (message: string) => void = () => {},
): Promise<ProbeAnswer> {
  if (path !== "/metrics") {
    return { status: probeStatus(beat, path), body: "" };
  }
  try {
    return { status: 200, body: await withReadLimit(readMetrics()) };
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    const message = `the watcher cannot serve /metrics: ${cause}. Fix the cause above, because Prometheus has no backup numbers until /metrics answers 200`;
    report(message);
    return { status: 500, body: message };
  }
}

function listenForProbes(
  beat: Beat,
  port: number,
  readMetrics: () => Promise<string>,
): Promise<Server> {
  const server = createServer((request, response) => {
    void answerProbe(beat, request.url, readMetrics, (message) =>
      console.error(message),
    ).then((answer) => {
      response
        .writeHead(answer.status, {
          "content-type": "text/plain; version=0.0.4",
        })
        .end(answer.body);
    });
  });
  return new Promise((listening, failed) => {
    server.once("error", (error) => {
      failed(
        new Error(
          `cannot serve the probes on port ${port}: ${error.message}. Set KORE_WATCH_PROBE_PORT to a free port, or unset it to use port ${defaultProbePort}`,
        ),
      );
    });
    server.listen(port, () => listening(server));
  });
}

function closeProbes(server: Server): Promise<void> {
  return new Promise((closed) => {
    server.close(() => closed());
    server.closeAllConnections();
  });
}

export async function watchRequestsUntilStopped(
  env: NodeJS.ProcessEnv,
  source: StopSource,
): Promise<void> {
  const stop = new AbortController();
  source.once("SIGTERM", () => stop.abort());
  source.once("SIGINT", () => stop.abort());
  if (env["KUBERNETES_SERVICE_HOST"] === undefined) {
    throw new Error(
      "KUBERNETES_SERVICE_HOST is not set, so the request watcher cannot reach the API server: run the request watcher in a pod of the cluster, because Kubernetes sets that variable in every pod",
    );
  }
  const expected = expectedDatabasesOf(env);
  const watched = requestsWatchedOf(env);
  const beat = createBeat(() => Date.now());
  const probes = await listenForProbes(beat, probePort(env), async () =>
    backupMetricsText(
      expected,
      await readFreshnessRecords(inClusterApiRequest(env)),
    ),
  );
  try {
    if (watched) {
      await watchRequestsWithin(env, stop.signal, () => beat.beat());
    } else {
      await keepBeating(stop.signal, () => beat.beat());
    }
  } finally {
    await closeProbes(probes);
  }
}

export function requestsWatchedOf(env: NodeJS.ProcessEnv): boolean {
  const raw = env["KORE_WATCH_REQUESTS"];
  if (raw === undefined || raw === "on") {
    return true;
  }
  if (raw === "off") {
    return false;
  }
  throw new Error(
    `KORE_WATCH_REQUESTS is "${raw}", which is neither on nor off: set it to on while backup-request-hook is on, or to off while it is off`,
  );
}

const idleBeatMilliseconds = 30_000;

export function keepBeating(
  signal: AbortSignal,
  beat: () => void,
): Promise<void> {
  return new Promise((finished) => {
    if (signal.aborted) {
      finished();
      return;
    }
    const timer = setInterval(beat, idleBeatMilliseconds);
    signal.addEventListener("abort", () => {
      clearInterval(timer);
      finished();
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  watchRequestsUntilStopped(process.env, process)
    .then(() => {
      process.exitCode = 0;
    })
    .catch((error: unknown) => {
      console.error(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    });
}
