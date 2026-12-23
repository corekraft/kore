import { featureEnabled, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import {
  fencedOverlays,
  platformUpVersionFenceFlag,
  startBaselineOf,
  versionRecordName,
  versionRecordNamespace,
} from "./version-fence-read.js";

export interface LockDigestEntry {
  asset: string;
  digest: string;
  signer: string;
}

export interface VersionRecordInput {
  commit: string;
  tag: string;
  lockDigests: readonly LockDigestEntry[];
}

const COMMIT_ID = /^[0-9a-f]{40}$/;
const GENERATION = /^[1-9][0-9]*$/;
const WRITE_BOUND = "10s";
const RECORD_FIX =
  "Ask the release owner for the record-reset step, then rerun platform up.";
const missingRecordLine = `configmaps "${versionRecordName}" not found`;
const movedLine = /AlreadyExists|Conflict|the object has been modified/;
const timeoutLine = /Timeout|timed out|deadline exceeded/;

function timedOut(error: unknown): boolean {
  const detail =
    error instanceof CommandError ? error.result.stderr : errorMessage(error);
  return timeoutLine.test(detail);
}

export async function writeVersionRecord(
  repository: Repository,
  runner: Runner,
  input: VersionRecordInput,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return (
      "the version record was not written on " +
      repository.environment.name +
      ", because the flag `platform-up-version-fence` is off. platform up goes on without it."
    );
  }
  if (!COMMIT_ID.test(input.commit)) {
    throw new Error(
      `the commit ${input.commit} is not a full commit id, so the version record cannot hold it. Pass the 40-character commit that git rev-parse HEAD prints, then rerun platform up.`,
    );
  }
  const fenced = fencedOverlays.includes(repository.environment.name);
  const next = fenced
    ? nextRecordFromStart(repository, runner)
    : await nextRecordAsOnMain(repository, runner);
  const data = {
    commit: input.commit,
    tag: input.tag,
    lockDigests: JSON.stringify(input.lockDigests),
    generation: String(next.generation),
  };
  const context = repository.environment.kubeContext;
  const scope = ["--context", context, "--namespace", versionRecordNamespace];
  const verb =
    next.kind === "create"
      ? [
          "create",
          "configmap",
          versionRecordName,
          ...Object.entries(data).map(
            ([key, value]) => `--from-literal=${key}=${value}`,
          ),
        ]
      : [
          "patch",
          "configmap",
          versionRecordName,
          "--type",
          "merge",
          "--patch",
          JSON.stringify({
            metadata: { resourceVersion: next.resourceVersion },
            data,
          }),
        ];
  await sendWrite(
    repository,
    runner,
    [...scope, ...verb, `--request-timeout=${WRITE_BOUND}`],
    fenced,
  );
  return undefined;
}

type NextRecord =
  | { kind: "create"; generation: 1 }
  | { kind: "patch"; resourceVersion: string; generation: number };

async function nextRecordAsOnMain(
  repository: Repository,
  runner: Runner,
): Promise<NextRecord> {
  const current = await readRecordNow(repository, runner);
  if (current === undefined) {
    return { kind: "create", generation: 1 };
  }
  return {
    kind: "patch",
    resourceVersion: current.resourceVersion,
    generation: current.generation + 1,
  };
}

async function readRecordNow(
  repository: Repository,
  runner: Runner,
): Promise<{ resourceVersion: string; generation: number } | undefined> {
  const context = repository.environment.kubeContext;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "--namespace",
        versionRecordNamespace,
        "get",
        "configmap",
        versionRecordName,
        "--output",
        "json",
        `--request-timeout=${WRITE_BOUND}`,
      ],
      { capture: true },
    ));
  } catch (error) {
    if (
      error instanceof CommandError &&
      error.result.stderr.includes(missingRecordLine)
    ) {
      return undefined;
    }
    throw new Error(
      `${context} did not answer: kubectl --context ${context} get configmap ${versionRecordName} failed: ${errorMessage(error)}. platform up cannot write the version record without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
  const record = parseRecord(stdout);
  const resourceVersion = record.metadata?.resourceVersion;
  const generation = record.data?.generation;
  if (
    typeof resourceVersion !== "string" ||
    typeof generation !== "string" ||
    !GENERATION.test(generation)
  ) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} has no readable generation or resource version, so the write cannot tell which generation comes next. ${RECORD_FIX}`,
    );
  }
  return { resourceVersion, generation: Number(generation) };
}

function parseRecord(stdout: string): {
  metadata?: { resourceVersion?: unknown };
  data?: { generation?: unknown };
} {
  try {
    return JSON.parse(stdout) ?? {};
  } catch {
    return {};
  }
}

function nextRecordFromStart(
  repository: Repository,
  runner: Runner,
): NextRecord {
  const start = startBaselineOf(runner);
  if (start === undefined) {
    throw new Error(
      `the version record of ${repository.environment.name} was not read at the start of this run, so the write cannot tell whether a newer run wrote it. platform up reads the record at its start on nonprod and prod while the flag \`platform-up-version-fence\` is on. Rerun platform up, which reads the record before it changes the cluster.`,
    );
  }
  if (start.state === "absent") {
    return { kind: "create", generation: 1 };
  }
  if (
    start.resourceVersion === undefined ||
    start.generation === undefined ||
    !GENERATION.test(start.generation)
  ) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} has no readable generation or resource version, so the write cannot tell which generation comes next. ${RECORD_FIX}`,
    );
  }
  return {
    kind: "patch",
    resourceVersion: start.resourceVersion,
    generation: Number(start.generation) + 1,
  };
}

async function sendWrite(
  repository: Repository,
  runner: Runner,
  args: readonly string[],
  fenced: boolean,
): Promise<void> {
  try {
    await runner.run("kubectl", args, { capture: true });
  } catch (error) {
    if (
      error instanceof CommandError &&
      (movedLine.test(error.result.stderr) ||
        (fenced && error.result.stderr.includes(missingRecordLine)))
    ) {
      throw new Error(
        fenced ? movedMessage(repository) : raceMessage(repository),
      );
    }
    if (timedOut(error)) {
      throw new Error(
        `the write of the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} timed out. ${mayExistLine(repository)}`,
      );
    }
    throw new Error(
      `the write of the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} failed: ${errorMessage(error)}. ${mayExistLine(repository)}`,
    );
  }
}

function raceMessage(repository: Repository): string {
  return `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} is not written: another run wrote first. This run refuses to overwrite it. Rerun platform up to read the record that the other run wrote.`;
}

function movedMessage(repository: Repository): string {
  const context = repository.environment.kubeContext;
  return `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} changed, appeared or went away after this run read it at its start, so this run does not write over it. The cluster changes of this run have already landed. Read the record with kubectl --context ${context} --namespace ${versionRecordNamespace} get configmap ${versionRecordName} --output yaml, then rerun platform up from the newer commit that it holds. If the record is gone, ask the release owner for the record-reset step, then rerun platform up.`;
}

function mayExistLine(repository: Repository): string {
  return `The cluster may still apply the write, so the record may exist with the new values. Check it with kubectl --context ${repository.environment.kubeContext} --namespace ${versionRecordNamespace} get configmap ${versionRecordName} --output yaml, then rerun platform up.`;
}
