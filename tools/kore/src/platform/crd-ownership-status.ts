import {
  crdOwners,
  providerOwnsCrd,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupStatus, type BackupStatus } from "./backup-status.js";
import { backupAuditRows, type BackupAuditRow } from "./backup-audit-rows.js";
import { capacityStatus, type CapacityStatus } from "./capacity-status.js";
import {
  chartVersionStatus,
  type ChartVersionStatus,
} from "./chart-version-status.js";
import { errorMessage } from "./probe.js";
import { platformStatus, type ComponentStatus } from "./status.js";

export const crdOwnershipStatusName = "crd-ownership";

export interface CrdOwnershipFindings {
  total: number;
  unowned: string[];
  multiple: { name: string; owners: string[] }[];
  providerOwned: string[];
}

export interface CrdOwnershipStatus {
  name: string;
  namespace: string;
  status: "ready" | "missing" | "degraded";
  detail: string;
  crds?: CrdOwnershipFindings;
}

function classifyCrds(
  repository: Repository,
  names: string[],
): Pick<CrdOwnershipFindings, "unowned" | "multiple" | "providerOwned"> {
  const unowned: string[] = [];
  const multiple: CrdOwnershipFindings["multiple"] = [];
  const providerOwned: string[] = [];
  for (const name of names) {
    if (providerOwnsCrd(repository.environment.providerOwnedCRDGroups, name)) {
      providerOwned.push(name);
      continue;
    }
    const owners = crdOwners(repository.catalog.components, name);
    if (owners.length === 0) {
      unowned.push(name);
    } else if (owners.length > 1) {
      multiple.push({ name, owners });
    }
  }
  return { unowned, multiple, providerOwned };
}

export async function crdOwnershipStatus(
  repository: Repository,
  runner: Runner,
): Promise<CrdOwnershipStatus> {
  const identity = { name: crdOwnershipStatusName, namespace: "cluster" };
  let names: string[];
  try {
    const { stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "get",
        "crd",
        "--output",
        "json",
      ],
      { capture: true },
    );
    const list = JSON.parse(stdout) as {
      items?: { metadata?: { name?: string } }[];
    };
    names = (list.items ?? [])
      .map((item) => item.metadata?.name)
      .filter((name): name is string => name !== undefined)
      .sort();
  } catch (error) {
    return {
      ...identity,
      status: "missing",
      detail: `CRDs could not be listed: ${errorMessage(error)}`,
    };
  }
  const { unowned, multiple, providerOwned } = classifyCrds(repository, names);
  const crds = { total: names.length, unowned, multiple, providerOwned };
  const problems = [
    ...unowned.map((name) => `${name} has no catalog owner`),
    ...multiple.map(
      ({ name, owners }) =>
        `${name} has several owners: ${owners.join(" and ")}`,
    ),
  ];
  return problems.length === 0
    ? {
        ...identity,
        status: "ready",
        detail:
          providerOwned.length === 0
            ? `all ${names.length} CRDs have exactly one catalog owner`
            : `all ${names.length} CRDs have exactly one owner: ${names.length - providerOwned.length} catalog-owned, ${providerOwned.length} provider-owned`,
        crds,
      }
    : {
        ...identity,
        status: "degraded",
        detail: `${problems.join("; ")}. Declare each in one component's ownsCRDs or ownsCRDGroups, or in the environment's providerOwnedCRDGroups when the provider ships it`,
        crds,
      };
}

type StatusRow =
  | ComponentStatus
  | CrdOwnershipStatus
  | CapacityStatus
  | BackupStatus
  | ChartVersionStatus
  | BackupAuditRow;

export async function platformStatusReport(
  repository: Repository,
  runner: Runner,
  only?: readonly string[],
): Promise<StatusRow[]> {
  const rows: StatusRow[] = await platformStatus(repository, runner, only);
  if (!only) {
    rows.push(await crdOwnershipStatus(repository, runner));
    rows.push(await capacityStatus(repository, runner));
    const backups = await backupStatus(repository, runner);
    if (backups) {
      rows.push(backups);
    }
    rows.push(...(await backupAuditRows(repository, runner)));
    rows.push(...(await chartVersionStatus(repository, runner)));
  }
  return rows;
}
