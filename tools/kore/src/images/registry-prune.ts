import {
  featureEnabled,
  registryPruneFlag,
  revertKeepFlag,
  type Repository,
} from "../config/index.js";
import { RegistryPruneError } from "./registry-prune-error.js";

const runTag = /^kore-local-[0-9a-f]{12}$/;
const digestIn = /@(sha256:[a-f0-9]{64})/;

const revertDepth = 3;

export interface RevertRecord {
  services: Map<string, string[]>;
  soaking: Set<string>;
}

function revertKept(record: RevertRecord): Set<string> {
  const kept = new Set(record.soaking);
  for (const digests of record.services.values()) {
    for (const digest of [...new Set(digests)].slice(0, revertDepth)) {
      kept.add(digest);
    }
  }
  return kept;
}

export interface RegistryAdmin {
  repositories: () => Promise<string[]>;
  tags: (repository: string) => Promise<string[]>;
  digest: (repository: string, tag: string) => Promise<string>;
  created: (repository: string, tag: string) => Promise<number>;
  remove: (repository: string, digest: string) => Promise<void>;
}

export interface RegistryPruneDependencies {
  holdsLease: () => Promise<boolean>;
  podImages: () => Promise<Set<string>>;
  lockedDigests: () => Promise<Set<string>>;
  revert: () => Promise<RevertRecord>;
  admin: RegistryAdmin;
  collectGarbage: () => Promise<void>;
  now: () => number;
  keepWindowMs: number;
}

async function protectedDigests(
  pods: Set<string>,
  dependencies: RegistryPruneDependencies,
): Promise<Set<string>> {
  const spared = new Set(await dependencies.lockedDigests());
  for (const image of pods) {
    const named = digestIn.exec(image)?.[1];
    if (named !== undefined) {
      spared.add(named);
    }
  }
  return spared;
}

async function pruneRepository(
  name: string,
  pods: Set<string>,
  spared: Set<string>,
  dependencies: RegistryPruneDependencies,
): Promise<number> {
  const { admin } = dependencies;
  const candidates: { tag: string; digest: string }[] = [];
  for (const tag of await admin.tags(name)) {
    const digest = await admin.digest(name, tag);
    const inUse = [...pods].some((image) => image.includes(`/${name}:${tag}`));
    if (runTag.test(tag) && !inUse) {
      candidates.push({ tag, digest });
    } else {
      spared.add(digest);
    }
  }
  const doomed = new Set<string>();
  for (const { tag, digest } of candidates) {
    const age = dependencies.now() - (await admin.created(name, tag));
    if (age > dependencies.keepWindowMs) {
      doomed.add(digest);
    } else {
      spared.add(digest);
    }
  }
  const deletable = [...doomed].filter((digest) => !spared.has(digest));
  for (const digest of deletable) {
    await admin.remove(name, digest);
  }
  return deletable.length;
}

export async function pruneRegistryTags(
  repository: Repository,
  dependencies: RegistryPruneDependencies,
): Promise<number> {
  if (!featureEnabled(repository.environment, registryPruneFlag)) {
    return 0;
  }
  if (!(await dependencies.holdsLease())) {
    throw new RegistryPruneError(
      "refusing to prune registry tags without the host lease: a live run's tags would be at risk. Run it from `kore local up`, which holds the lease",
    );
  }
  const pods = await dependencies.podImages();
  const spared = await protectedDigests(pods, dependencies);
  if (featureEnabled(repository.environment, revertKeepFlag)) {
    for (const digest of revertKept(await dependencies.revert())) {
      spared.add(digest);
    }
  }
  let removed = 0;
  for (const name of await dependencies.admin.repositories()) {
    removed += await pruneRepository(name, pods, spared, dependencies);
  }
  if (removed > 0) {
    await dependencies.collectGarbage();
  }
  return removed;
}
