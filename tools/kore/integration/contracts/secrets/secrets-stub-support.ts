import type {
  Caller,
  SecretDeleteStore,
  SecretsDependencies,
  SecretSummary,
  TokenVerifier,
} from "../../../src/security/index.js";

export interface SecretsStub {
  store: SecretDeleteStore;
  verifier: TokenVerifier;
  lines: string[];
  dependencies: SecretsDependencies;
}

export function createSecretsStub(
  callers: Readonly<Record<string, Caller>> = {},
): SecretsStub {
  const knownCallers = new Map(Object.entries(callers));
  const valuesByPath = new Map<string, string[]>();
  const lines: string[] = [];
  const store: SecretDeleteStore = {
    async write(path, value) {
      const values = valuesByPath.get(path) ?? [];
      values.push(value);
      valuesByPath.set(path, values);
      return { version: values.length };
    },
    async currentVersion(path) {
      const values = valuesByPath.get(path);
      return values === undefined || values.length === 0
        ? undefined
        : values.length;
    },
    async delete(path) {
      valuesByPath.delete(path);
    },
    async list(suborg) {
      const prefix = `${suborg}/`;
      const summaries: SecretSummary[] = [];
      for (const [path, values] of valuesByPath) {
        if (path.startsWith(prefix)) {
          summaries.push({
            name: path.slice(prefix.length),
            versions: values.map((_, index) => index + 1),
          });
        }
      }
      return summaries;
    },
  };
  const verifier: TokenVerifier = {
    async verify(token) {
      return knownCallers.get(token);
    },
  };
  const log = (line: string) => {
    lines.push(line);
  };
  return {
    store,
    verifier,
    lines,
    dependencies: {
      verifier,
      store,
      log,
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue: {
        read: async () => ({
          facts: {
            restoreDrillPassed: true,
            snapshotJobRan: true,
            offBoxCopiesConfirmed: true,
          },
          failedReads: [],
        }),
      },
      restorableBackup: {
        holdsVersion: async () => ({ holds: true, reason: "" }),
      },
    },
  };
}
