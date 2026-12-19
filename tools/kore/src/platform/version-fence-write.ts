import { featureEnabled, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import {
  platformUpVersionFenceFlag,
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
const losingWriteLine = /AlreadyExists|Conflict|the object has been modified/;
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
  const current = await readGeneration(repository, runner);
  const generation = current === undefined ? 1 : current.generation + 1;
  const data = {
    commit: input.commit,
    tag: input.tag,
    lockDigests: JSON.stringify(input.lockDigests),
    generation: String(generation),
  };
  const context = repository.environment.kubeContext;
  const scope = ["--context", context, "--namespace", versionRecordNamespace];
  const verb =
    current === undefined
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
            metadata: { resourceVersion: current.resourceVersion },
            data,
          }),
        ];
  await sendWrite(repository, runner, [
    ...scope,
    ...verb,
    `--request-timeout=${WRITE_BOUND}`,
  ]);
  return undefined;
}

type Generation = { resourceVersion: string; generation: number };

async function readGeneration(
  repository: Repository,
  runner: Runner,
): Promise<Generation | undefined> {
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
  let record:
    | {
        metadata?: { resourceVersion?: unknown };
        data?: { generation?: unknown };
      }
    | undefined;
  try {
    record = JSON.parse(stdout);
  } catch {
    record = undefined;
  }
  const resourceVersion = record?.metadata?.resourceVersion;
  const generation = record?.data?.generation;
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

async function sendWrite(
  repository: Repository,
  runner: Runner,
  args: readonly string[],
): Promise<void> {
  try {
    await runner.run("kubectl", args, { capture: true });
  } catch (error) {
    if (
      error instanceof CommandError &&
      losingWriteLine.test(error.result.stderr)
    ) {
      throw new Error(
        `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} is not written: another run wrote first. This run refuses to overwrite it. Rerun platform up to read the record that the other run wrote.`,
      );
    }
    if (timedOut(error)) {
      throw new Error(
        `the write of the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} timed out. The cluster may still apply the write, so the record may exist with the new values. Check it with kubectl --context ${repository.environment.kubeContext} --namespace ${versionRecordNamespace} get configmap ${versionRecordName} --output yaml, then rerun platform up.`,
      );
    }
    throw new Error(
      `the write of the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} failed: ${errorMessage(error)}. The record keeps its old values. Check the kubeconfig context ${repository.environment.kubeContext} and that the cluster answers, then rerun platform up.`,
    );
  }
}
