import type { ReleaseFiles } from "./rollout-backup-gate-pins.js";

export const PINS = {
  composition: "0.0.0-aaa111",
  cloudnativePg: "0.29.1",
  openbaoChart: "0.30.8",
  openbaoImage: "2.7.3@sha256:old",
  openbaoValues: "2.7.3@sha256:old",
  openbaoMirror: "2.7.3@sha256:old",
  k3s: "v1.37.2+k3s1",
  unrelated: "0.0.0-bbb222",
};

export type Pins = typeof PINS;

export function release(overrides: Partial<Pins> = {}): ReleaseFiles {
  const pins = { ...PINS, ...overrides };
  return {
    platformChartsLock: JSON.stringify({
      version: 1,
      entries: {
        "kore-postgresql-api": {
          chart: "kore-postgresql-api",
          digest: "sha256:composition",
          version: pins.composition,
        },
        "kore-app": {
          chart: "kore-app",
          digest: "sha256:app",
          version: pins.unrelated,
        },
      },
    }),
    catalogVersions: JSON.stringify({
      components: {
        "cloudnative-pg": pins.cloudnativePg,
        openbao: pins.openbaoChart,
      },
      images: { openbao: pins.openbaoImage },
    }),
    openbaoValues: JSON.stringify({
      server: { image: { tag: pins.openbaoValues } },
    }),
    openbaoMirrorValues: JSON.stringify({
      server: { image: { tag: pins.openbaoMirror } },
    }),
    k3sDefaults: `k3s_version: ${pins.k3s}\n`,
  };
}
