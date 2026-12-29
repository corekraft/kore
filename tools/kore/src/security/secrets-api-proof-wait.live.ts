import { proofContext, type ProofNames } from "./secrets-api-proof.js";
import type { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import { healthScript } from "./secrets-api-proof-objects.js";

const waitBudgetMs = 60_000;
const tryTimeoutMs = 2_000;
const tryPauseMs = 1_000;
const healthPath = "/v1/sys/health";
const endpointsStep = (namespace: string) =>
  `Check the Service with kubectl --context ${proofContext} -n ${namespace} get endpoints openbao, then run the proof again.`;
const logsStep = (namespace: string) =>
  `Check its logs with kubectl --context ${proofContext} -n ${namespace} logs deployment/openbao, then run the proof again.`;

export interface WaitClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const systemClock: WaitClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

interface HealthAnswer {
  answered: boolean;
  status: number;
  detail: string;
}

interface PodRead {
  address: string;
  answer: HealthAnswer;
}

async function healthRead(
  cluster: ProofCluster,
  url: string,
  timeoutMs: number,
  namespace: string,
): Promise<HealthAnswer> {
  const result = await cluster.kubectl(
    [
      "exec",
      "-i",
      "-n",
      namespace,
      "deployment/proof-client",
      "--",
      "/nodejs/bin/node",
      "-e",
      healthScript,
    ],
    JSON.stringify({ url, timeoutMs }),
  );
  if (result.code !== 0) {
    return {
      answered: false,
      status: 0,
      detail: `kubectl exec failed: ${(result.stderr || result.stdout).trim()}`,
    };
  }
  const parsed = JSON.parse(result.stdout) as { status: number; body: string };
  if (parsed.status === 0) {
    return { answered: false, status: 0, detail: parsed.body };
  }
  return { answered: true, status: parsed.status, detail: "" };
}

async function podRead(
  cluster: ProofCluster,
  names: ProofNames,
  timeoutMs: number,
): Promise<PodRead> {
  const pods = await cluster.kubectl([
    "-n",
    names.namespace,
    "get",
    "pods",
    "-l",
    "app.kubernetes.io/name=openbao",
    "-o",
    "jsonpath={.items[0].status.podIP}",
  ]);
  const ip = pods.stdout.trim();
  if (pods.code !== 0 || ip === "") {
    return {
      address: "",
      answer: {
        answered: false,
        status: 0,
        detail: `no pod IP for deployment/openbao: ${(pods.stderr || pods.stdout).trim() || "no pod matches"}`,
      },
    };
  }
  const address = `http://${ip}:${new URL(names.openBaoAddress).port}`;
  return {
    address,
    answer: await healthRead(
      cluster,
      `${address}${healthPath}`,
      timeoutMs,
      names.namespace,
    ),
  };
}

function podPart(pod: PodRead | undefined): string {
  if (pod === undefined) {
    return `The pod address was not read, because the ${waitBudgetMs / 1000} seconds ended.`;
  }
  if (pod.answer.answered) {
    return `The pod address ${pod.address} answered with status ${pod.answer.status}.`;
  }
  return `The pod address ${pod.address || "(no pod IP)"} did not answer (${pod.answer.detail}).`;
}

function tryCount(tries: number): string {
  return `${tries} ${tries === 1 ? "try" : "tries"}`;
}

function elapsedSeconds(clock: WaitClock, started: number): string {
  return ((clock.now() - started) / 1000).toFixed(1);
}

export async function waitForOpenBao(
  cluster: ProofCluster,
  names: ProofNames,
  report: (line: string) => void,
  clock: WaitClock = systemClock,
): Promise<void> {
  const started = clock.now();
  const left = () => waitBudgetMs - (clock.now() - started);
  const serviceUrl = `${names.openBaoAddress}${healthPath}`;
  let tries = 0;
  let podAnswered = false;
  while (left() > 0) {
    tries += 1;
    const service = await healthRead(
      cluster,
      serviceUrl,
      Math.min(tryTimeoutMs, left()),
      names.namespace,
    );
    if (service.answered) {
      report(
        `try ${tries}: the Service address ${names.openBaoAddress} answered with status ${service.status}.`,
      );
      report(
        `OpenBao answered the health read through the Service address after ${tryCount(tries)} in ${elapsedSeconds(clock, started)} seconds.`,
      );
      return;
    }
    const pod =
      left() > 0
        ? await podRead(cluster, names, Math.min(tryTimeoutMs, left()))
        : undefined;
    podAnswered = podAnswered || pod?.answer.answered === true;
    report(
      `try ${tries}: the Service address ${names.openBaoAddress} did not answer (${service.detail}). ${podPart(pod)}`,
    );
    if (left() > 0) {
      await clock.sleep(Math.min(tryPauseMs, left()));
    }
  }
  const summary = `OpenBao did not answer the health read through the Service address after ${tryCount(tries)} in ${elapsedSeconds(clock, started)} seconds.`;
  report(summary);
  throw new Error(
    `${summary} ${podAnswered ? endpointsStep(names.namespace) : logsStep(names.namespace)}`,
  );
}
