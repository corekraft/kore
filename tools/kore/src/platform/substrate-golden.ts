import { kubectl, notFound, type ClusterReads } from "./substrate-cluster.js";

export const goldenMarkerName = "kore-local-golden-build";
export const goldenMarkerNamespace = "ate-system";
export const goldenRunName = "kore-local-golden-run";
export const ledgerName = "golden-snapshot-digests";
export const recordCronJob = "golden-digest-record";
export const verifyCronJob = "golden-digest-verify";

export interface GoldenMarker {
  templateName: string;
}

export interface GoldenMarkerPorts {
  readMarker(): Promise<GoldenMarker | undefined>;
}

export interface GoldenNamespaces {
  cron: string;
  ledger: string;
}

export interface GoldenRun {
  templateName: string;
  before: string[];
}

export interface JobRun {
  succeeded: boolean;
  lines: string[];
  logs: string;
}

export interface GoldenClock {
  now(): number;
  sleep(milliseconds: number): Promise<void>;
}

export interface GoldenJobs {
  readRun(): Promise<GoldenRun | undefined>;
  writeRun(run: GoldenRun): Promise<void>;
  ledgerUris(): Promise<string[]>;
  runCronJob(name: string): Promise<JobRun>;
  writeMarker(templateName: string): Promise<void>;
  clearRun(): Promise<void>;
  kubeContext: string;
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

function markerFix(kubeContext: string): string {
  return `Delete the marker with kubectl --context ${kubeContext} delete configmap ${goldenMarkerName} --namespace ${goldenMarkerNamespace}, then run kore platform up --environment local again.`;
}

export function parseGoldenMarker(
  text: string,
  kubeContext: string,
): GoldenMarker {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} is not JSON (${String(error)}). ${markerFix(kubeContext)}`,
    );
  }
  const templateName = (parsed as { data?: { templateName?: unknown } })?.data
    ?.templateName;
  if (typeof templateName !== "string" || !templatePattern.test(templateName)) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} has data.templateName ${JSON.stringify(templateName)}, and it must be sandbox-<12 hexadecimal characters>. ${markerFix(kubeContext)}`,
    );
  }
  return { templateName };
}

export const recordWaitMilliseconds = 60 * 60 * 1000;
export const recordPollMilliseconds = 30 * 1000;

export async function recordGolden(
  jobs: GoldenJobs,
  templateName: string,
  clock: GoldenClock,
): Promise<void> {
  const before = await firstRead(jobs, templateName);
  const deadline = clock.now() + recordWaitMilliseconds;
  for (;;) {
    const job = await jobs.runCronJob(recordCronJob);
    if (!job.succeeded) {
      throw new Error(
        `The record Job ended with "${lastLine(job)}". Read its log with ${job.logs}, then run kore platform up --environment local again.`,
      );
    }
    const after = await jobs.ledgerUris();
    if (after.some((uri) => !before.includes(uri))) {
      return;
    }
    if (clock.now() >= deadline) {
      throw new Error(
        `The record Job held no snapshot that the ledger did not hold at the first read of this golden build, in one hour of record runs. No marker is written. Start no agent sandbox. If the store already held a snapshot of this template before the build, the build adds none. After agent-runtime confirms that snapshot is this template's, set the before list of the ConfigMap ${goldenRunName} to an empty list with kubectl --context ${jobs.kubeContext} patch configmap ${goldenRunName} --namespace ${goldenMarkerNamespace} --type merge -p '{"data":{"before":"[]"}}'. Then run kore platform up --environment local again, so that record and verify both run.`,
      );
    }
    await clock.sleep(recordPollMilliseconds);
  }
}

async function firstRead(
  jobs: GoldenJobs,
  templateName: string,
): Promise<string[]> {
  const run = await jobs.readRun();
  if (run !== undefined && run.templateName === templateName) {
    return run.before;
  }
  const before = await jobs.ledgerUris();
  await jobs.writeRun({ templateName, before });
  return before;
}

export async function verifyGolden(
  jobs: GoldenJobs,
  templateName: string,
): Promise<void> {
  const job = await jobs.runCronJob(verifyCronJob);
  if (!job.succeeded || lastLine(job) !== "result equal") {
    throw new Error(
      `The verify Job ended with "${lastLine(job)}", not "result equal". No marker was written, and the run stays for the next start. Read its log with ${job.logs}, then run kore platform up --environment local again.`,
    );
  }
  await jobs.writeMarker(templateName);
  await jobs.clearRun();
}

function lastLine(job: JobRun): string {
  return job.lines.at(-1) ?? "";
}

export async function kubectlGoldenMarker(
  reads: ClusterReads,
): Promise<GoldenMarker | undefined> {
  let text: string;
  try {
    text = await kubectl(reads, [
      "get",
      "configmap",
      goldenMarkerName,
      "-n",
      goldenMarkerNamespace,
      "-o",
      "json",
    ]);
  } catch (error) {
    if (notFound(error)) {
      return undefined;
    }
    throw error;
  }
  return parseGoldenMarker(text, reads.kubeContext);
}
