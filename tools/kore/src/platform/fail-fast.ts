import {
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, withSignal, type Runner } from "../runtime/index.js";
import { findings, type Finding } from "./fail-fast-detect.js";
import { releasePodLogs } from "./fail-fast-logs.js";
import { maskLogText } from "./fail-fast-mask.js";

const LOG_LINES = "20";
const releaseFailureLogsFlag = "platform-release-failure-logs";
const NOT_READY_LOGS_HEAD =
  "Logs of pods not ready, read before any rollback removed them:";

export interface WatchClock {
  now(): number;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}
export interface WatchOptions {
  clock?: WatchClock;
  intervalMs?: number;
  graceMs?: number;
}
export interface ReconcileOptions extends WatchOptions {
  onHost?: boolean | undefined;
}

const realClock: WatchClock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      if (signal.aborted) {
        done();
      } else {
        signal.addEventListener("abort", done, { once: true });
      }
    }),
};

async function previousLogs(
  runner: Runner,
  base: string[],
  finding: Finding,
): Promise<string> {
  if (!finding.logs) {
    return "";
  }
  try {
    const { stdout } = await runner.run(
      "kubectl",
      [
        ...base,
        "logs",
        finding.pod,
        "--container",
        finding.logs.container,
        "--previous",
        "--tail",
        LOG_LINES,
      ],
      { capture: true },
    );
    return stdout.trim();
  } catch (error) {
    if (error instanceof CommandError) {
      return "";
    }
    throw error;
  }
}

export class FailFastError extends Error {}

async function diagnosis(
  runner: Runner,
  base: string[],
  component: Component,
  finding: Finding,
): Promise<FailFastError> {
  return new FailFastError(
    `component ${component.name} failed: ${await describe(runner, base, finding)}`,
  );
}

async function describe(
  runner: Runner,
  base: string[],
  finding: Finding,
): Promise<string> {
  const logs = await previousLogs(runner, base, finding);
  const where =
    finding.where ??
    (finding.subject === "scheduling"
      ? `pod ${finding.pod}`
      : `pod ${finding.pod} ${finding.subject}`);
  const detail = finding.detail ? `: ${finding.detail}` : "";
  return [
    `${where} ${finding.state}${detail}`.replace(
      /^(pod \S+ is stuck in \S+) /,
      "$1: ",
    ),
    ...(logs ? [`Previous logs (last ${LOG_LINES} lines):`, logs] : []),
    finding.hint,
  ].join("\n");
}

interface Observation {
  stop: AbortSignal;
  base: string[];
  findings: Finding[];
  readLogs: boolean;
  logs: Map<string, string>;
}

async function keepLogs(
  runner: Runner,
  base: string[],
  release: string,
  logs: Map<string, string>,
): Promise<void> {
  const pods = await releasePodLogs(runner, base, release).catch(
    (error: unknown) => {
      if (error instanceof CommandError) {
        return [];
      }
      throw error;
    },
  );
  for (const { pod, ready, text } of pods) {
    if (ready) {
      logs.delete(pod);
    } else if (text !== "") {
      logs.set(pod, maskLogText(text));
    }
  }
}

async function look(
  runner: Runner,
  base: string[],
  release: string,
  observation: Observation,
): Promise<Finding[]> {
  const current = await findings(runner, base, release);
  observation.findings = current;
  if (observation.readLogs) {
    await keepLogs(runner, base, release, observation.logs);
  }
  return current;
}

async function watchNamespace(
  runner: Runner,
  repository: Repository,
  component: Component,
  options: WatchOptions,
  observation: Observation,
): Promise<FailFastError | undefined> {
  const stop = observation.stop;
  const clock = options.clock ?? realClock;
  const interval = options.intervalMs ?? 5000;
  const grace = options.graceMs ?? 60000;
  const base = [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    component.namespace,
  ];
  observation.base = base;
  const firstSeen = new Map<string, number>();
  while (!stop.aborted) {
    await clock.sleep(interval, stop);
    if (stop.aborted) {
      return undefined;
    }
    const current = await look(runner, base, component.name, observation);
    const now = clock.now();
    const keys = new Set(current.map(({ key }) => key));
    for (const key of firstSeen.keys()) {
      if (!keys.has(key)) {
        firstSeen.delete(key);
      }
    }
    for (const finding of current) {
      const since = firstSeen.get(finding.key) ?? now;
      firstSeen.set(finding.key, since);
      if (
        !finding.persists ||
        now - since >= grace * (finding.slow ? 1.5 : 1)
      ) {
        return await diagnosis(runner, base, component, finding);
      }
    }
  }
  return undefined;
}

async function withObservation(
  runner: Runner,
  component: Component,
  error: unknown,
  observation: Observation,
): Promise<unknown> {
  if (
    !(error instanceof Error) ||
    (observation.findings.length === 0 && observation.logs.size === 0)
  ) {
    return error;
  }
  const seen = await Promise.all(
    observation.findings.map((finding) =>
      describe(runner, observation.base, finding),
    ),
  );
  const logged = [...observation.logs].map(
    ([pod, text]) => `pod ${pod}:\n${text}`,
  );
  error.message = [
    error.message,
    ...(seen.length > 0
      ? [`The watch of ${component.namespace} last saw:`, ...seen]
      : []),
    ...(logged.length > 0 ? [NOT_READY_LOGS_HEAD, ...logged] : []),
  ].join("\n");
  return error;
}

export async function withFailFast<T>(
  repository: Repository,
  runner: Runner,
  component: Component,
  run: (runner: Runner) => Promise<T>,
  options: WatchOptions = {},
): Promise<T> {
  const stop = new AbortController();
  const cancel = new AbortController();
  let failure: Error | undefined;
  const observation: Observation = {
    stop: stop.signal,
    base: [],
    findings: [],
    readLogs: featureEnabled(repository.environment, releaseFailureLogsFlag),
    logs: new Map(),
  };
  const watching = watchNamespace(
    runner,
    repository,
    component,
    options,
    observation,
  ).then(
    (found) => {
      if (found && !stop.signal.aborted) {
        failure = found;
        cancel.abort();
      }
    },
    (error: unknown) => {
      if (!stop.signal.aborted) {
        failure = error instanceof Error ? error : new Error(String(error));
        cancel.abort();
      }
    },
  );
  let outcome: { value: T } | { error: unknown };
  try {
    outcome = { value: await run(withSignal(runner, cancel.signal)) };
  } catch (error) {
    outcome = { error };
  }
  stop.abort();
  await watching;
  if (failure && cancel.signal.aborted) {
    throw failure;
  }
  if ("error" in outcome) {
    throw await withObservation(runner, component, outcome.error, observation);
  }
  return outcome.value;
}
