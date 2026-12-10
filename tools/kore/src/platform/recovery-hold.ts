export interface RecoveryBlocker {
  subject: string;
  reason: string;
  clearedBy: string;
}

export type RecoveryHold =
  { held: false } | { held: true; blockers: readonly RecoveryBlocker[] };

export interface RecoveryHoldInputs {
  environment: string;
  backedUpDatabases: readonly string[];
  emptyOnPurpose: readonly string[];
  isRestored: (database: string) => Promise<boolean>;
  uncopiedServices: () => Promise<readonly string[]>;
}

function restoreBlocker(
  environment: string,
  database: string,
): RecoveryBlocker {
  return {
    subject: database,
    reason: `${database} is backed up but not restored yet, so the hold stays`,
    clearedBy: `kore data restore --environment ${environment} --from <object key of the newest backup of ${database}>`,
  };
}

function copyBlocker(environment: string, service: string): RecoveryBlocker {
  return {
    subject: service,
    reason: `the images of ${service} are not copied yet, so the hold stays`,
    clearedBy: `kore images copy-app --environment ${environment} --service ${service}`,
  };
}

export async function decideRecoveryHold(
  inputs: RecoveryHoldInputs,
): Promise<RecoveryHold> {
  const blockers: RecoveryBlocker[] = [];
  for (const database of inputs.backedUpDatabases) {
    if (inputs.emptyOnPurpose.includes(database)) {
      continue;
    }
    if (!(await inputs.isRestored(database))) {
      blockers.push(restoreBlocker(inputs.environment, database));
    }
  }
  for (const service of await inputs.uncopiedServices()) {
    blockers.push(copyBlocker(inputs.environment, service));
  }
  return blockers.length === 0 ? { held: false } : { held: true, blockers };
}
