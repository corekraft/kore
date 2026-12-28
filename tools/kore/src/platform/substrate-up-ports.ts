import {
  applySubstrateSettings,
  catalogComponent,
  type SubstrateApply,
} from "./substrate-apply.js";
import { clusterConditions } from "./substrate-cluster.js";
import {
  recordGolden,
  verifyGolden,
  type GoldenClock,
} from "./substrate-golden.js";
import { kubectlGoldenJobs, systemClock } from "./substrate-golden-jobs.js";
import { readClosedProofFromCluster } from "./substrate-proof.js";
import { readSettings, substrateRelease } from "./substrate-settings.js";
import type { SubstrateStartPorts } from "./substrate-start.js";
import type { RenderedSubstrate } from "./substrate-template.js";

type ClusterPorts = Omit<SubstrateStartPorts, "work" | "verify">;

export function sharedPorts(apply: SubstrateApply): ClusterPorts {
  return {
    readSettings: () => readSettings(apply.reads, apply.serviceNamespace),
    applySettings: (settings) => applySubstrateSettings(apply, settings),
    conditions: clusterConditions(apply.reads, apply.serviceNamespace),
    readClosedProof: () => readClosedProofFromCluster(apply.reads),
  };
}

export function goldenPorts(
  apply: SubstrateApply,
  rendered: RenderedSubstrate,
  clock: GoldenClock = systemClock,
): Pick<SubstrateStartPorts, "work" | "verify"> {
  const cron = {
    ...catalogComponent(apply.repository, substrateRelease),
    namespace: rendered.namespaces.cron,
  };
  return {
    work: () =>
      apply.watch(cron, (guarded) =>
        recordGolden(
          kubectlGoldenJobs(
            { ...apply.reads, runner: guarded },
            rendered.namespaces,
            clock,
          ),
          rendered.templateName,
          clock,
        ),
      ),
    verify: () =>
      apply.watch(cron, (guarded) =>
        verifyGolden(
          kubectlGoldenJobs(
            { ...apply.reads, runner: guarded },
            rendered.namespaces,
            clock,
          ),
          rendered.templateName,
        ),
      ),
  };
}
