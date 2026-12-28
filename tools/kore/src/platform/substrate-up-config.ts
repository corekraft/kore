import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { ClusterReads } from "./substrate-cluster.js";
import {
  realFiles,
  type SubstrateApply,
  type SubstrateFiles,
} from "./substrate-apply.js";
import type { GoldenClock } from "./substrate-golden.js";
import { serviceImage, serviceNamespace } from "./substrate-service.js";
import { configuredSandboxApi } from "./substrate-settings.js";
import {
  substrateClosedOwner,
  type SubstrateSettings,
} from "./substrate-start.js";

export interface SubstrateUpOptions {
  files?: SubstrateFiles;
  clock?: GoldenClock;
}

export function filesFor(options: SubstrateUpOptions): SubstrateFiles {
  return options.files ?? realFiles;
}

export function applyFor(
  repository: Repository,
  reads: ClusterReads,
  files: SubstrateFiles,
): SubstrateApply {
  return {
    repository,
    runner: reads.runner,
    reads,
    files,
    serviceNamespace: serviceNamespace(repository.catalog),
    setupImage: () =>
      serviceImage({ images: repository.approved?.images ?? [] }),
  };
}

export function configuredSettingsFor(
  repository: Repository,
  files: SubstrateFiles,
): SubstrateSettings {
  const flags = files.read(
    join(
      repository.root,
      "infra",
      "environments",
      repository.environment.name,
      "flags",
      "agent-runtime.json",
    ),
  );
  return {
    storeWrites: false,
    bootstrapOwners: [substrateClosedOwner],
    sandboxApi: configuredSandboxApi(flags),
  };
}
