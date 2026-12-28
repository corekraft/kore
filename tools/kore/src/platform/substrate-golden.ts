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

export async function recordGolden(
  jobs: GoldenJobs,
  templateName: string,
): Promise<void> {
  const before = await firstRead(jobs, templateName);
  const job = await jobs.runCronJob(recordCronJob);
  if (!job.succeeded) {
    throw new Error(
      `The record Job ended with "${lastLine(job)}", so it recorded nothing. Start no agent sandbox. Run the golden build again, then run the record again. If the cause repeats, ask agent-runtime.`,
    );
  }
  const after = await jobs.ledgerUris();
  if (!after.some((uri) => !before.includes(uri))) {
    throw new Error(
      `The record Job holds no snapshot that the ledger did not hold at the first read of this golden build. Start no agent sandbox. Run the golden build again, then run the record again. If the store still holds no new tag, ask agent-runtime.`,
    );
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
      `The verify Job ended with "${lastLine(job)}", not "result equal". No marker was written, and the run stays for the next start. Start no agent sandbox, and ask agent-runtime why the store differs from the ledger.`,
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
