import {
  kubectl,
  kubectlJson,
  notFound,
  type ClusterReads,
} from "./substrate-cluster.js";
import {
  goldenMarkerName,
  goldenMarkerNamespace,
  goldenRunName,
  ledgerName,
  type GoldenClock,
  type GoldenJobs,
  type GoldenNamespaces,
  type GoldenRun,
  type JobRun,
} from "./substrate-golden.js";

const ledgerKey = "digests.json";
const jobWaitMilliseconds = 1_800_000;
const jobPollMilliseconds = 5_000;

export const systemClock: GoldenClock = {
  now: () => Date.now(),
  sleep: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

export function kubectlGoldenJobs(
  reads: ClusterReads,
  namespaces: GoldenNamespaces,
  clock: GoldenClock,
): GoldenJobs {
  return {
    ...runAndMarker(reads),
    ...ledgerAndJobs(reads, namespaces, clock),
    kubeContext: reads.kubeContext,
  };
}

function runAndMarker(
  reads: ClusterReads,
): Pick<GoldenJobs, "readRun" | "writeRun" | "writeMarker" | "clearRun"> {
  return {
    async readRun() {
      let map: { data?: Record<string, string> };
      try {
        map = (await kubectlJson(reads, [
          "get",
          "configmap",
          goldenRunName,
          "-n",
          goldenMarkerNamespace,
        ])) as typeof map;
      } catch (error) {
        if (notFound(error)) {
          return undefined;
        }
        throw error;
      }
      return parseRun(map.data, reads.kubeContext);
    },
    async writeRun(run) {
      await replaceConfigMap(reads, goldenRunName, [
        `--from-literal=templateName=${run.templateName}`,
        `--from-literal=before=${JSON.stringify(run.before)}`,
      ]);
    },
    async writeMarker(templateName) {
      await replaceConfigMap(reads, goldenMarkerName, [
        `--from-literal=templateName=${templateName}`,
      ]);
    },
    async clearRun() {
      await deleteConfigMap(reads, goldenRunName);
    },
  };
}

function ledgerAndJobs(
  reads: ClusterReads,
  namespaces: GoldenNamespaces,
  clock: GoldenClock,
): Pick<GoldenJobs, "ledgerUris" | "runCronJob"> {
  return {
    async ledgerUris() {
      const map = (await kubectlJson(reads, [
        "get",
        "configmap",
        ledgerName,
        "-n",
        namespaces.ledger,
      ])) as { data?: Record<string, string> };
      const text = map.data?.[ledgerKey];
      return text === undefined ? [] : parseLedger(text, namespaces.ledger);
    },
    async runCronJob(name) {
      const job = `${name}-${clock.now()}`;
      await kubectl(reads, [
        "create",
        "job",
        job,
        `--from=cronjob/${name}`,
        "-n",
        namespaces.cron,
      ]);
      const outcome = await waitForJob(reads, job, namespaces.cron, clock);
      const logs = await kubectl(reads, [
        "logs",
        `job/${job}`,
        "-n",
        namespaces.cron,
      ]);
      return jobRun(outcome, logs);
    },
  };
}

function jobRun(outcome: "succeeded" | "failed", logs: string): JobRun {
  return {
    succeeded: outcome === "succeeded",
    lines: logs
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

async function replaceConfigMap(
  reads: ClusterReads,
  name: string,
  literals: string[],
): Promise<void> {
  await deleteConfigMap(reads, name);
  await kubectl(reads, [
    "create",
    "configmap",
    name,
    "-n",
    goldenMarkerNamespace,
    ...literals,
  ]);
}

async function deleteConfigMap(reads: ClusterReads, name: string) {
  await kubectl(reads, [
    "delete",
    "configmap",
    name,
    "-n",
    goldenMarkerNamespace,
    "--ignore-not-found",
  ]);
}

function parseLedger(text: string, namespace: string): string[] {
  let parsed: { snapshots?: { snapshotUri?: unknown }[] };
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The key ${ledgerKey} of the ConfigMap ${ledgerName} in ${namespace} is not valid JSON (${String(error)}). Nothing was recorded. Ask agent-runtime before the golden run.`,
    );
  }
  return (parsed.snapshots ?? []).map((snapshot) => {
    if (typeof snapshot.snapshotUri !== "string") {
      throw new Error(
        `The key ${ledgerKey} of the ConfigMap ${ledgerName} in ${namespace} has an entry with no snapshotUri. Ask agent-runtime before the golden run.`,
      );
    }
    return snapshot.snapshotUri;
  });
}

function runFix(kubeContext: string): string {
  return `Delete the run with kubectl --context ${kubeContext} delete configmap ${goldenRunName} --namespace ${goldenMarkerNamespace}, then run kore platform up --environment local again.`;
}

function parseRun(
  data: Record<string, string> | undefined,
  kubeContext: string,
): GoldenRun {
  let before: unknown;
  try {
    before = JSON.parse(data?.before ?? "null");
  } catch (error) {
    throw new Error(
      `The ConfigMap ${goldenRunName} in ${goldenMarkerNamespace} has a before list that is not JSON (${String(error)}). ${runFix(kubeContext)}`,
    );
  }
  if (
    !Array.isArray(before) ||
    !before.every((uri) => typeof uri === "string")
  ) {
    throw new Error(
      `The ConfigMap ${goldenRunName} in ${goldenMarkerNamespace} has no before list of snapshot URIs. ${runFix(kubeContext)}`,
    );
  }
  return { templateName: data?.templateName ?? "", before: before as string[] };
}

async function jobOutcome(
  reads: ClusterReads,
  job: string,
  namespace: string,
): Promise<"succeeded" | "failed" | undefined> {
  const status = (
    (await kubectlJson(reads, ["get", "job", job, "-n", namespace])) as {
      status?: { succeeded?: number; failed?: number };
    }
  ).status;
  if ((status?.succeeded ?? 0) > 0) {
    return "succeeded";
  }
  if ((status?.failed ?? 0) > 0) {
    return "failed";
  }
  return undefined;
}

async function waitForJob(
  reads: ClusterReads,
  job: string,
  namespace: string,
  clock: GoldenClock,
): Promise<"succeeded" | "failed"> {
  const deadline = clock.now() + jobWaitMilliseconds;
  let outcome = await jobOutcome(reads, job, namespace);
  while (outcome === undefined) {
    if (clock.now() >= deadline) {
      throw new Error(
        `The Job ${job} in ${namespace} neither completed nor failed within 30 minutes. Read it with kubectl --context ${reads.kubeContext} describe job ${job} --namespace ${namespace}. Start no agent sandbox until it ends, and ask agent-runtime.`,
      );
    }
    await clock.sleep(jobPollMilliseconds);
    outcome = await jobOutcome(reads, job, namespace);
  }
  return outcome;
}
