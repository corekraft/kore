import { featureEnabled, type Environment } from "../config/index.js";
import { checkRevertTarget, type RevertTargetPorts } from "./revert-target.js";

const revertRecordFlag = "app-delivery-revert";
const fullCommitSha = /^[0-9a-f]{40}$/;

export interface ReleaseComponent {
  digest: string;
  attestation: string;
  rejected?: string[];
}

export interface ReleaseRecord {
  metadata: { name: string };
  spec: { commit: string; components: Record<string, ReleaseComponent> };
}

export interface RevertInput {
  service: string;
  badDigest: string;
  targetDigest: string;
  bumpCommit: string;
  record: ReleaseRecord;
}

export interface RevertRunnerPort {
  run(argv: readonly string[]): Promise<void>;
}

export type RevertRecordPorts = RevertTargetPorts & {
  runner: RevertRunnerPort;
};

export type RevertResult =
  | {
      item: "revert";
      verdict: "pass";
      plan: { command: string[]; record: ReleaseRecord };
    }
  | { item: "revert"; verdict: "fail"; reason: string };

function refused(reason: string): RevertResult {
  return { item: "revert", verdict: "fail", reason };
}

function holdersOf(record: ReleaseRecord, digest: string): string[] {
  return Object.entries(record.spec.components)
    .filter(([, component]) => component.digest === digest)
    .map(([name]) => name);
}

export function withRejectedDigest(
  record: ReleaseRecord,
  digest: string,
): ReleaseRecord {
  const held = holdersOf(record, digest);
  if (held.length === 0) {
    throw new Error(
      `the digest ${digest} is held by no component of ${record.metadata.name}, so it cannot go on the rejected list. To fix: pass a digest that a component of ${record.metadata.name} runs now, as its release file names it.`,
    );
  }
  const components = Object.fromEntries(
    Object.entries(record.spec.components).map(([name, component]) => {
      const rejected = component.rejected ?? [];
      return [
        name,
        held.includes(name) && !rejected.includes(digest)
          ? { ...component, rejected: [...rejected, digest] }
          : component,
      ];
    }),
  );
  return { ...record, spec: { ...record.spec, components } };
}

export async function planRevert(
  environment: Pick<Environment, "features">,
  input: RevertInput,
  ports: RevertRecordPorts,
): Promise<RevertResult> {
  const { service, badDigest, targetDigest, bumpCommit, record } = input;

  if (!featureEnabled(environment, revertRecordFlag)) {
    return refused(
      `the revert of ${service} is refused, because the flag ${revertRecordFlag} is off. To fix: ${revertRecordFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    );
  }

  const target = await checkRevertTarget(
    environment,
    { service, digest: targetDigest },
    ports,
  );
  if (target.verdict === "fail") {
    return refused(target.reason);
  }

  const held = holdersOf(record, badDigest);
  if (held.length !== 1) {
    return refused(
      held.length === 0
        ? `the digest ${badDigest} is held by no component of ${service}, so the revert has no component to return. To fix: pass the digest a component of ${service} runs now, as its release file names it.`
        : `the digest ${badDigest} is held by more than one component of ${service} (${held.join(", ")}), so the revert cannot tell which to return. To fix: give each component of ${service} its own digest, then revert again.`,
    );
  }

  if (!fullCommitSha.test(bumpCommit)) {
    return refused(
      `the bump commit ${bumpCommit} of ${service} is not a 40-character commit SHA, so git cannot revert it. To fix: pass the full commit SHA of the bump that deployed ${badDigest}.`,
    );
  }

  const command = ["git", "revert", "--no-edit", bumpCommit];
  try {
    await ports.runner.run(command);
  } catch (error) {
    return refused(
      `the revert of ${service} did not run: ${error instanceof Error ? error.message : String(error)}. To fix: make git revert ${bumpCommit} work where the revert runs, then run the revert of ${service} again.`,
    );
  }

  return {
    item: "revert",
    verdict: "pass",
    plan: { command, record: withRejectedDigest(record, badDigest) },
  };
}
