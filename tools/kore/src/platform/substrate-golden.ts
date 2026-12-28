import {
  kubectl,
  kubectlJson,
  type ClusterReads,
} from "./substrate-cluster.js";

export const goldenMarkerName = "kore-local-golden-build";
export const goldenMarkerNamespace = "ate-system";
export const ledgerName = "golden-snapshot-digests";
const ledgerKey = "digests.json";
export const recordCronJob = "golden-digest-record";
export const verifyCronJob = "golden-digest-verify";

export interface GoldenMarker {
  templateName: string;
}

export interface GoldenMarkerPorts {
  readMarker(): Promise<GoldenMarker | undefined>;
}

export interface GoldenJobs {
  ledgerUris(): Promise<string[]>;
  runCronJob(name: string): Promise<string[]>;
  writeMarker(templateName: string): Promise<void>;
}

const templatePattern = /^sandbox-[0-9a-f]{12}$/;

export function goldenBuildNeeded(
  marker: GoldenMarker | undefined,
  templateName: string,
): boolean {
  return marker === undefined || marker.templateName !== templateName;
}

export async function goldenNeedsBuild(
  ports: GoldenMarkerPorts,
  templateName: string,
): Promise<boolean> {
  return goldenBuildNeeded(await ports.readMarker(), templateName);
}

export function parseGoldenMarker(text: string): GoldenMarker {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} is not JSON (${String(error)}). Read it with kubectl --context k3d-kore-local --namespace ${goldenMarkerNamespace} get configmap ${goldenMarkerName} -o json.`,
    );
  }
  const templateName = (parsed as { data?: { templateName?: unknown } })?.data
    ?.templateName;
  if (typeof templateName !== "string" || !templatePattern.test(templateName)) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} has data.templateName ${JSON.stringify(templateName)}, and it must be sandbox-<12 hexadecimal characters>. Read it with kubectl --context k3d-kore-local --namespace ${goldenMarkerNamespace} get configmap ${goldenMarkerName} -o json.`,
    );
  }
  return { templateName };
}

export async function recordGolden(jobs: GoldenJobs): Promise<void> {
  const before = await jobs.ledgerUris();
  await jobs.runCronJob(recordCronJob);
  const after = await jobs.ledgerUris();
  if (!after.some((uri) => !before.includes(uri))) {
    throw new Error(
      `The record Job holds no snapshot that the ledger did not hold before the record. Start no agent sandbox. Run the golden build again, then run the record again. If the store still holds no new tag, ask agent-runtime.`,
    );
  }
}

export async function verifyGolden(
  jobs: GoldenJobs,
  templateName: string,
): Promise<void> {
  const lines = await jobs.runCronJob(verifyCronJob);
  const last = lines.at(-1) ?? "";
  if (last !== "result equal") {
    throw new Error(
      `The verify Job ended with "${last}", not "result equal". No marker was written. Start no agent sandbox, and ask agent-runtime why the store differs from the ledger.`,
    );
  }
  await jobs.writeMarker(templateName);
}

function parseLedger(text: string): string[] {
  let parsed: { snapshots?: { snapshotUri?: unknown }[] };
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The key ${ledgerKey} of the ConfigMap ${ledgerName} in ${goldenMarkerNamespace} is not valid JSON (${String(error)}). Nothing was recorded. Ask agent-runtime before the golden run.`,
    );
  }
  return (parsed.snapshots ?? []).map((snapshot) => {
    if (typeof snapshot.snapshotUri !== "string") {
      throw new Error(
        `The key ${ledgerKey} of the ConfigMap ${ledgerName} has an entry with no snapshotUri. Ask agent-runtime before the golden run.`,
      );
    }
    return snapshot.snapshotUri;
  });
}

export function kubectlGoldenJobs(
  reads: ClusterReads,
  namespace: string,
  now: () => number = Date.now,
): GoldenJobs {
  return {
    async ledgerUris() {
      const map = (await kubectlJson(reads, [
        "get",
        "configmap",
        ledgerName,
        "-n",
        namespace,
      ])) as { data?: Record<string, string> };
      const text = map.data?.[ledgerKey];
      return text === undefined ? [] : parseLedger(text);
    },
    async runCronJob(name) {
      const job = `${name}-${now()}`;
      await kubectl(reads, [
        "create",
        "job",
        job,
        `--from=cronjob/${name}`,
        "-n",
        namespace,
      ]);
      await kubectl(reads, [
        "wait",
        "--for=condition=complete",
        `job/${job}`,
        "-n",
        namespace,
        "--timeout=900s",
      ]);
      const logs = await kubectl(reads, [
        "logs",
        `job/${job}`,
        "-n",
        namespace,
      ]);
      return logs
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
    },
    async writeMarker(templateName) {
      await kubectl(reads, [
        "delete",
        "configmap",
        goldenMarkerName,
        "-n",
        goldenMarkerNamespace,
        "--ignore-not-found",
      ]);
      await kubectl(reads, [
        "create",
        "configmap",
        goldenMarkerName,
        "-n",
        goldenMarkerNamespace,
        `--from-literal=templateName=${templateName}`,
      ]);
    },
  };
}
