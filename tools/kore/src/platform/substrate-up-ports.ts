import {
  applySubstrateSettings,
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
import { readSettings } from "./substrate-settings.js";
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
  const jobs = kubectlGoldenJobs(apply.reads, rendered.namespaces, clock);
  return {
    work: () => recordGolden(jobs, rendered.templateName),
    verify: () => verifyGolden(jobs, rendered.templateName),
  };
}

export function noGoldenPorts(): Pick<SubstrateStartPorts, "work" | "verify"> {
  const unplanned = async (): Promise<void> => {
    throw new Error(
      "No golden build is planned, so no golden Job runs. Nothing was opened. Read the error above, then run kore platform up --environment local again.",
    );
  };
  return { work: unplanned, verify: unplanned };
}
