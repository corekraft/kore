import { IdeaRepository, outcomeSection } from "../idea/index.js";
import type { OutcomeRecords } from "./outcome-records.js";
import {
  NO_SOURCES,
  type AppFlagWindows,
  type ProofSources,
} from "./app-windows.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import {
  namedBy,
  namesOf,
  type OutcomeEnvironment,
} from "./environment-names.js";
import { readProofLock } from "./recorded-lock.js";
import { chartDifferences, type ReleaseLock } from "./release-lock.js";

export type ProofSource =
  "live-run" | "owner-waiver" | "release-gate-clearance";

export interface Proof {
  idea: string;
  path: string;
  source: ProofSource;
}

export interface WindowProof {
  source: "platform-window";
  path: string;
}

export type FoundProof = Proof | WindowProof;

function fieldBlock(section: string): string[] {
  const body = section.split("\n").slice(1);
  const start = body.findIndex((line) => line.trim() !== "");
  const rest = start === -1 ? [] : body.slice(start);
  const end = rest.findIndex((line) => line.trim() === "");
  return end === -1 ? rest : rest.slice(0, end);
}

export function lines(section: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of fieldBlock(section)) {
    const match = /^- ([A-Za-z]+):\s*(.*)$/.exec(line);
    if (match?.[1] !== undefined && !found.has(match[1])) {
      found.set(match[1], (match[2] ?? "").trim());
    }
  }
  return found;
}

export interface ActivationProof {
  proof: Proof | undefined;
  refused: string[];
}

export type Judge = (
  path: string,
  fields: Map<string, string>,
) => string | undefined;

const WAIVER_REFUSED =
  "an owner waiver is not accepted in production environment";

function waiverRefusal(path: string, environment: string): string {
  return `${path}: ${WAIVER_REFUSED} ${environment} (ADR 0147), so a live run is required`;
}

export function isWaiverRefusal(reason: string): boolean {
  return reason.includes(`: ${WAIVER_REFUSED} `);
}

export async function scan(
  repo: OutcomeRecords,
  flag: string,
  environment: OutcomeEnvironment,
  judge: Judge,
  production: boolean,
): Promise<ActivationProof> {
  let waived: Proof | undefined;
  const refused: string[] = [];
  const names = namesOf(environment);
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = lines(section);
    const source = fields.get("Source");
    if (
      fields.get("Result") !== "confirmed" ||
      fields.get("Kind") !== "verification" ||
      fields.get("Flag") !== flag ||
      !namedBy(fields.get("Environment"), names)
    ) {
      continue;
    }
    if (source === "live-run") {
      const reason = judge(record.path, fields);
      if (reason === undefined) {
        return {
          proof: { idea: record.number, path: record.path, source },
          refused: [],
        };
      }
      refused.push(reason);
    }
    if (source === "owner-waiver") {
      if (production) {
        refused.push(
          waiverRefusal(record.path, fields.get("Environment") ?? ""),
        );
      } else if (waived === undefined) {
        waived = { idea: record.number, path: record.path, source };
      }
    }
  }
  return { proof: waived, refused };
}

async function platformWindow(
  windows: AppFlagWindows,
  flag: string,
  environment: OutcomeEnvironment,
): Promise<WindowProof | undefined> {
  for (const name of namesOf(environment)) {
    const record = (await windows.list(flag, name)).find(
      (w) =>
        w.flag === flag &&
        w.environment === name &&
        w.kind === "verification" &&
        w.result === "confirmed",
    );
    if (record !== undefined) {
      return { source: "platform-window", path: record.path };
    }
  }
  return undefined;
}

export async function clearanceProof(
  repo: OutcomeRecords,
  flag: string,
  environment: string,
  accepted: () => Promise<boolean>,
): Promise<Proof | undefined> {
  if (environment === LOCAL_ENVIRONMENT) {
    return undefined;
  }
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = lines(section);
    if (
      fields.get("Result") === "confirmed" &&
      fields.get("Kind") === "verification" &&
      fields.get("Source") === "release-gate-clearance" &&
      fields.get("Flag") === flag &&
      fields.get("Environment") === LOCAL_ENVIRONMENT
    ) {
      return (await accepted())
        ? {
            idea: record.number,
            path: record.path,
            source: "release-gate-clearance",
          }
        : undefined;
    }
  }
  return undefined;
}

export async function findProof(
  repo: IdeaRepository,
  flag: string,
  environment: OutcomeEnvironment,
  sources: ProofSources = NO_SOURCES,
  production = false,
): Promise<FoundProof | undefined> {
  const idea = (
    await scan(repo, flag, environment, () => undefined, production)
  ).proof;
  if (idea !== undefined) {
    return idea;
  }
  return sources.isAppFlag(flag)
    ? await platformWindow(sources.windows, flag, environment)
    : undefined;
}

const MAIN_LOCK_COMPARED =
  "it is a main-lock proof, so activation compares it with the release chart lock";
const MAIN_LOCK_DIFFERS = "its main-lock charts differ from the release lock";

export function isMainLockRefusal(reason: string): boolean {
  return (
    reason.includes(`: ${MAIN_LOCK_COMPARED};`) ||
    reason.includes(`: ${MAIN_LOCK_DIFFERS}:`)
  );
}

export function lockJudge(release: ReleaseLock | undefined): Judge {
  return (path, fields) => {
    const lock = readProofLock(fields);
    if (lock.kind === "invalid") {
      return `${path}: ${lock.reason}`;
    }
    if (lock.kind !== "main") {
      return undefined;
    }
    if (release === undefined) {
      return `${path}: ${MAIN_LOCK_COMPARED}; pass --chart-lock <platform-charts.lock.json> of the release`;
    }
    const differing = chartDifferences(lock.charts, release);
    return differing.length === 0
      ? undefined
      : `${path}: ${MAIN_LOCK_DIFFERS}: ${differing.join(", ")}`;
  };
}

export function countedSource(
  path: string,
  fields: Map<string, string>,
  judge: Judge,
  production: boolean,
): ProofSource | undefined {
  const source = fields.get("Source");
  if (source === "live-run") {
    return judge(path, fields) === undefined ? source : undefined;
  }
  return source === "owner-waiver" && !production ? source : undefined;
}

export async function liveRunFlags(
  repo: IdeaRepository,
  environment: string,
): Promise<Set<string>> {
  const found = new Set<string>();
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    const fields = section === undefined ? undefined : lines(section);
    const flag = fields?.get("Flag");
    if (
      flag !== undefined &&
      fields?.get("Source") === "live-run" &&
      fields.get("Environment") === environment
    ) {
      found.add(flag);
    }
  }
  return found;
}

export async function recordedProofs(
  repo: IdeaRepository,
  environment: OutcomeEnvironment,
  release: ReleaseLock | undefined,
  production = false,
): Promise<Map<string, Proof>> {
  const judge = lockJudge(release);
  const found = new Map<string, Proof>();
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = lines(section);
    const flag = fields.get("Flag");
    if (
      flag === undefined ||
      fields.get("Result") !== "confirmed" ||
      fields.get("Kind") !== "verification" ||
      !namedBy(fields.get("Environment"), namesOf(environment))
    ) {
      continue;
    }
    const source = countedSource(record.path, fields, judge, production);
    const at = { idea: record.number, path: record.path };
    if (source === "live-run" && found.get(flag)?.source !== "live-run") {
      found.set(flag, { ...at, source });
    } else if (source === "owner-waiver" && !found.has(flag)) {
      found.set(flag, { ...at, source });
    }
  }
  return found;
}
