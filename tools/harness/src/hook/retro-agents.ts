import { join } from "node:path";
import {
  DEFAULT_RETRO_HISTORY,
  HARNESS_CONFIG,
  parseHarnessConfig,
} from "../flow/index.js";
import { type CliDeps, type FileSystem } from "../runtime/index.js";
import { ledgerEvents } from "./retro-ledger.js";

export { sessionRoles } from "./retro-ledger.js";
import { proposalsFor, unusedAgents } from "./retro-proposals.js";
import { windowStart } from "./retro-scan.js";

const DAY_MS = 86_400_000;

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === "ENOENT";

export async function retroMinimums(
  fs: FileSystem,
  root: string,
): Promise<{ minDays: number; minSessions: number }> {
  let text: string;
  try {
    text = await fs.readFile(join(root, HARNESS_CONFIG));
  } catch (error) {
    if (isMissing(error)) {
      return { ...DEFAULT_RETRO_HISTORY };
    }
    throw error;
  }
  const parsed = parseHarnessConfig(text, HARNESS_CONFIG);
  if ("error" in parsed) {
    throw new Error(parsed.error);
  }
  return {
    minDays: parsed.retro?.minDays ?? DEFAULT_RETRO_HISTORY.minDays,
    minSessions: parsed.retro?.minSessions ?? DEFAULT_RETRO_HISTORY.minSessions,
  };
}

export async function skillNames(
  fs: FileSystem,
  root: string,
): Promise<string[] | undefined> {
  const dir = join(root, "skills");
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
  const names: string[] = [];
  for (const entry of entries) {
    if (
      (await fs.isDirectory(join(dir, entry))) &&
      (await fs.exists(join(dir, entry, "SKILL.md")))
    ) {
      names.push(entry);
    }
  }
  return names;
}

export interface AgentUsage {
  known: string[];
  launched: string[];
  ledgerDays: number;
}

export async function readAgentUsage(
  deps: CliDeps,
  root: string,
  sinceMs: number,
): Promise<AgentUsage> {
  let files: string[] = [];
  try {
    files = await deps.fs.readdir(join(root, ".claude", "agents"));
  } catch (error) {
    if (!isMissing(error)) {
      throw error;
    }
  }
  const known = files
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.slice(0, -".md".length))
    .sort();
  const events = await ledgerEvents(deps);
  if (events === undefined) {
    return { known, launched: [], ledgerDays: 0 };
  }
  const first = events
    .map((event) => Date.parse(event.recordedAt))
    .reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
  const launched = events
    .filter(
      (event) =>
        event.kind === "session.launch" &&
        Date.parse(event.recordedAt) >= sinceMs,
    )
    .flatMap((event) => event.role ?? []);
  return {
    known,
    launched: [...new Set(launched)].sort(),
    ledgerDays: Number.isFinite(first)
      ? Math.floor((deps.clock.now().getTime() - first) / DAY_MS)
      : 0,
  };
}

export interface Found {
  sessions: { count: number };
  skills: { unused: string[] };
  rules: { promotable: string[] };
  subagents: Record<string, number>;
}

export async function agentSection(
  deps: CliDeps,
  root: string,
  since: string | undefined,
  found: Found,
) {
  const usage = await readAgentUsage(deps, root, windowStart(since));
  const minimums = await retroMinimums(deps.fs, root);
  const inProcess = Object.fromEntries(
    Object.entries(found.subagents)
      .filter(([name]) => usage.known.includes(name))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const unused = unusedAgents(usage.known, [
    ...usage.launched,
    ...Object.keys(inProcess),
  ]);
  const { history, proposals } = proposalsFor({
    sessions: found.sessions.count,
    days: usage.ledgerDays,
    ...minimums,
    skills: found.skills.unused,
    agents: unused,
    promotable: found.rules.promotable,
  });
  return {
    agents: { known: usage.known, launched: usage.launched, inProcess, unused },
    proposals: { history, items: proposals },
  };
}
