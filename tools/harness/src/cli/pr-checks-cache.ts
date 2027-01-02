import {
  pollAttemptPath,
  readCachePath,
  type ReadCache,
} from "../ledger/index.js";
import {
  mainRoot,
  type CliDeps,
  type Clock,
  type FileSystem,
} from "../runtime/index.js";
import { settle, type ChecksReport } from "./pr-checks.js";
import { readCacheOn } from "./read-cache-flag.js";

export const CACHE_MAX_AGE_MS = 30_000;

export const POLL_IN_FLIGHT_MS = 15_000;

const REFRESH = "Run `harness ledger poll-read-cache` to refresh it.";

export interface CachedChecksTarget {
  path: string;
  repo: string;
  pr: number;
}

export type CachedChecks =
  | { ok: true; report: ChecksReport; head: string }
  | { ok: false; warning: string };

const refuse = (warning: string): CachedChecks => ({ ok: false, warning });

function parseCache(text: string): ReadCache | undefined {
  try {
    const cache = JSON.parse(text) as ReadCache;
    const shaped =
      Array.isArray(cache.pulls) &&
      cache.pulls.every((pull) => Array.isArray(pull.checkRuns));
    return shaped ? cache : undefined;
  } catch {
    return undefined;
  }
}

export async function readCachedChecks(
  deps: { fs: Pick<FileSystem, "exists" | "readFile">; clock: Clock },
  { path, repo, pr }: CachedChecksTarget,
): Promise<CachedChecks> {
  if (!(await deps.fs.exists(path))) {
    return refuse(
      `No read cache at ${path}, so pr checks read GitHub directly. ${REFRESH}`,
    );
  }
  const cache = parseCache(await deps.fs.readFile(path));
  if (cache === undefined) {
    return refuse(
      `The read cache at ${path} cannot be read, so pr checks read GitHub directly. ${REFRESH}`,
    );
  }
  const read =
    typeof cache.polledAt === "string" ? Date.parse(cache.polledAt) : NaN;
  const age = deps.clock.now().getTime() - read;
  if (!(age >= 0 && age <= CACHE_MAX_AGE_MS)) {
    return refuse(
      `The read cache was read at ${cache.polledAt}, which is not within ${CACHE_MAX_AGE_MS / 1000} seconds before now, so pr checks read GitHub directly. ${REFRESH}`,
    );
  }
  const attempt = pollAttemptPath(path);
  if (await deps.fs.exists(attempt)) {
    const started = Date.parse((await deps.fs.readFile(attempt)).trim());
    if (Number.isNaN(started)) {
      return refuse(
        `The poll attempt stamp at ${attempt} cannot be read, so pr checks cannot tell whether the last poll failed, and read GitHub directly. ${REFRESH}`,
      );
    }
    const running = deps.clock.now().getTime() - started;
    const inFlight = running >= 0 && running <= POLL_IN_FLIGHT_MS;
    if (started > read && !inFlight) {
      return refuse(
        `A poll of GitHub started at ${new Date(started).toISOString()}, after the cache was read at ${cache.polledAt}, and wrote no newer cache, so pr checks read GitHub directly. Check gh auth status, then run harness ledger poll-read-cache.`,
      );
    }
  }
  if (cache.repo !== repo) {
    return refuse(
      `The read cache at ${path} holds ${cache.repo}, not ${repo}, so pr checks read GitHub directly. ${REFRESH}`,
    );
  }
  const pull = cache.pulls.find((candidate) => candidate.number === pr);
  if (pull === undefined) {
    return refuse(
      `This pull request is not among the open pull requests in the read cache read at ${cache.polledAt}, so pr checks read GitHub directly. ${REFRESH}`,
    );
  }
  return { ok: true, report: settle(pull.checkRuns), head: pull.head };
}

export interface ChecksReaderTarget {
  repo: string;
  pr: number;
  head: string | undefined;
  flag?: string;
  direct: () => Promise<ChecksReport>;
}

type ReaderDeps = Pick<
  CliDeps,
  "fs" | "clock" | "env" | "cwd" | "root" | "runner" | "stderr"
>;

export async function checksReader(
  deps: ReaderDeps,
  target: ChecksReaderTarget,
): Promise<() => Promise<ChecksReport>> {
  const base = await mainRoot(deps);
  if (base === undefined || !(await readCacheOn(deps.fs, base, target.flag))) {
    return target.direct;
  }
  const path = readCachePath(base);
  let warned = false;
  const warn = (warning: string): void => {
    if (!warned) {
      warned = true;
      deps.stderr(`warning: ${warning}\n`);
    }
  };
  return async () => {
    const cached = await readCachedChecks(
      { fs: deps.fs, clock: deps.clock },
      { path, repo: target.repo, pr: target.pr },
    );
    if (!cached.ok) {
      warn(cached.warning);
      return target.direct();
    }
    if (target.head !== undefined && !cached.head.startsWith(target.head)) {
      warn(
        `The read cache holds head ${cached.head} for this pull request, not the expected ${target.head}, so pr checks read GitHub directly. ${REFRESH}`,
      );
      return target.direct();
    }
    if (cached.report.state === "green") {
      return target.direct();
    }
    return cached.report;
  };
}
