import { homedir } from "node:os";
import { join } from "node:path";
import { environments, readOverlay } from "../flag/index.js";
import { readPlans } from "../plan/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import type { ContextDeps, JournalEntry } from "./context.js";
import { windowStart } from "./retro-scan.js";

const JOURNAL_DIR = ".kore/state/journal";
export const PANE_RESULT_SUMMARY_FLAG = "pane-result-summary";
export const SIGNED_MAIN_SENDS_FLAG = "signed-main-sends";
export const MAIN_SESSION_WAIT_FLAG = "main-session-wait";
const FLAG_ENVIRONMENT = "local";
const PRINCIPLE_SECTIONS = [
  "platform",
  "platform-agents",
  "safety",
  "code",
  "testing",
  "changes",
  "references",
] as const;

async function localFlagOn(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(FLAG_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, FLAG_ENVIRONMENT);
  return overlay.features[flag] === true;
}

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === "ENOENT";

function parseEntries(text: string): JournalEntry[] {
  const entries: JournalEntry[] = [];
  for (const line of text.split("\n")) {
    try {
      const entry: unknown = JSON.parse(line);
      if (entry && typeof entry === "object") {
        entries.push(entry as JournalEntry);
      }
    } catch {}
  }
  return entries;
}

export async function readJournals(
  fs: FileSystem,
  root: string,
): Promise<Record<string, JournalEntry[]>> {
  const dir = join(root, JOURNAL_DIR);
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((name) => name.endsWith(".jsonl"));
  } catch (error) {
    if (isMissing(error)) {
      return {};
    }
    throw error;
  }
  const journals: Record<string, JournalEntry[]> = {};
  for (const name of names) {
    let text: string;
    try {
      text = await fs.readFile(join(dir, name));
    } catch {
      continue;
    }
    journals[name.slice(0, -".jsonl".length)] = parseEntries(text);
  }
  return journals;
}

async function sessionsSince(
  deps: CliDeps,
  root: string,
  date: string | null,
  current: string | undefined,
): Promise<number> {
  const config = deps.env["CLAUDE_CONFIG_DIR"] || join(homedir(), ".claude");
  const dir = join(config, "projects", root.replace(/[^a-zA-Z0-9]/g, "-"));
  let names: string[];
  try {
    names = await deps.fs.readdir(dir);
  } catch (error) {
    if (isMissing(error)) {
      return 0;
    }
    throw error;
  }
  const after = windowStart(date ?? undefined);
  let count = 0;
  for (const name of names) {
    if (
      name.endsWith(".jsonl") &&
      name !== `${current}.jsonl` &&
      (await deps.fs.mtimeMs(join(dir, name))) >= after
    ) {
      count += 1;
    }
  }
  return count;
}

async function readOptional(
  fs: FileSystem,
  path: string,
): Promise<string | null> {
  try {
    return await fs.readFile(path);
  } catch (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }
}

async function readRules(fs: FileSystem, root: string): Promise<string> {
  const texts = [await fs.readFile(join(root, "AGENTS.md"))];
  for (const section of PRINCIPLE_SECTIONS) {
    const text = await readOptional(
      fs,
      join(root, "docs/principles", section, "README.md"),
    );
    if (text !== null) {
      texts.push(text);
    }
  }
  return texts.join("\n\n");
}

export function realContextDeps(deps: CliDeps, root: string): ContextDeps {
  return {
    readJournals: () => readJournals(deps.fs, root),
    readAgents: () => readRules(deps.fs, root),
    readPlans: () => readPlans(deps),
    sessionsSince: (date, current) => sessionsSince(deps, root, date, current),
    paneResultSummaryOn: () =>
      localFlagOn(deps.fs, root, PANE_RESULT_SUMMARY_FLAG),
    signedMainSendsOn: () => localFlagOn(deps.fs, root, SIGNED_MAIN_SENDS_FLAG),
    mainSessionWaitOn: () => localFlagOn(deps.fs, root, MAIN_SESSION_WAIT_FLAG),
  };
}
