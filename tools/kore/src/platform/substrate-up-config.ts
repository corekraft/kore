import { join } from "node:path";
import type { Repository } from "../config/index.js";
import { watchRuns, type WatchOptions } from "./substrate-watch.js";
import {
  catalogComponent,
  realFiles,
  type SubstrateApply,
  type SubstrateFiles,
} from "./substrate-apply.js";
import type { GoldenClock } from "./substrate-golden.js";
import { serviceNamespace } from "./substrate-service.js";
import {
  configuredSandboxApi,
  serviceRelease,
  substrateNamespace,
  substrateRelease,
} from "./substrate-settings.js";
import {
  substrateClosedOwner,
  type SubstrateSettings,
} from "./substrate-start.js";

export interface SubstrateUpOptions {
  files?: SubstrateFiles;
  clock?: GoldenClock;
}

export function substrateReleaseTargets(repository: Repository) {
  return [
    {
      ...catalogComponent(repository, substrateRelease),
      namespace: substrateNamespace,
    },
    {
      ...catalogComponent(repository, serviceRelease),
      namespace: serviceNamespace(repository.catalog),
    },
  ];
}

export function filesFor(options: SubstrateUpOptions): SubstrateFiles {
  return options.files ?? realFiles;
}

export function applyFor(
  repository: Repository,
  reads: SubstrateApply["reads"],
  files: SubstrateFiles,
  configured: SubstrateSettings,
  watchOptions: WatchOptions = {},
): SubstrateApply {
  return {
    repository,
    runner: reads.runner,
    reads,
    files,
    serviceNamespace: serviceNamespace(repository.catalog),
    configured,
    watch: watchRuns(repository, reads.runner, watchOptions),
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
