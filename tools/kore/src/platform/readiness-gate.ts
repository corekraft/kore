import type { Repository } from "../config/index.js";
import { assertExpectedCluster } from "../cluster/index.js";
import type { Runner } from "../runtime/index.js";
import {
  assertAdmissionGateOpen,
  ensureClosedAdmissionGate,
  openAdmissionGate,
  readAdmissionGate,
} from "./admission-gate.js";
import {
  evaluateReadiness,
  readinessFailureSummary,
  recordReadinessEvidence,
  tryRecordReadinessEvidence,
  type ReadinessEvidence,
} from "./readiness-manifest.js";
import { imageInventoryStatusName, platformStatus } from "./status.js";

export async function openApplicationAdmission(
  repository: Repository,
  runner: Runner,
): Promise<ReadinessEvidence> {
  const rows = await platformStatus(repository, runner);
  const inventory = rows.find(({ name }) => name === imageInventoryStatusName);
  if (inventory) {
    process.stderr.write(`image inventory: ${inventory.detail}\n`);
  }
  const evidence = evaluateReadiness(repository, rows);
  if (evidence.state !== "open") {
    await ensureClosedAdmissionGate(repository, runner);
    await tryRecordReadinessEvidence(repository, runner, evidence, (message) =>
      process.stderr.write(`${message}\n`),
    );
    throw new Error(
      `the application admission gate stays closed: ${readinessFailureSummary(evidence)}. Fix the failing prerequisite and rerun kore platform up`,
    );
  }
  await recordReadinessEvidence(repository, runner, evidence);
  await openAdmissionGate(repository, runner);
  await assertAdmissionGateOpen(repository, runner);
  return evidence;
}

export interface GateCheckResult {
  closed: boolean;
  evidence: ReadinessEvidence;
  failures: ReadinessEvidence["failures"];
}

export async function closeGateIfDegraded(
  repository: Repository,
  runner: Runner,
): Promise<GateCheckResult> {
  await assertExpectedCluster(repository, runner);
  const rows = await platformStatus(repository, runner);
  const evidence = evaluateReadiness(repository, rows);
  const failures = evidence.failures;
  if (failures.length === 0) {
    return { closed: false, evidence, failures };
  }
  const gate = await readAdmissionGate(repository, runner);
  if (gate === undefined) {
    return { closed: false, evidence, failures };
  }
  const closed = gate.state !== "closed";
  await ensureClosedAdmissionGate(repository, runner);
  await tryRecordReadinessEvidence(repository, runner, evidence, (message) =>
    process.stderr.write(`${message}\n`),
  );
  return { closed, evidence, failures };
}
