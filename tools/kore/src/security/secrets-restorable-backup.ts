export interface RestorableBackupAnswer {
  holds: boolean;
  reason: string;
}

export interface RestorableBackupPort {
  holdsVersion(path: string, version: number): Promise<RestorableBackupAnswer>;
}

export const refusesEveryRestorableBackup: RestorableBackupPort = {
  async holdsVersion() {
    return {
      holds: false,
      reason:
        "No check exists yet that a restorable backup holds the version, so this API removes nothing. The check is part of [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369).",
    };
  },
};
