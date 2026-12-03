import { IdeaRepository, outcomeSection } from "../idea/index.js";
import type { Clock, FileSystem } from "../runtime/index.js";
import {
  OUTCOME_KINDS,
  OUTCOME_SOURCES,
  RESULTS,
  type Outcome,
  type Result,
} from "./model.js";

export interface RecordedOutcome {
  idea: string;
  path: string;
  result: Result;
  kind: Outcome["kind"];
  source: Outcome["source"];
  flag?: string;
  environment?: string;
  evidence: string;
  recorded: string;
  summary: string;
}

function sectionParts(section: string): {
  fields: Map<string, string>;
  summary: string;
} {
  const body = section.split("\n").slice(1);
  const start = body.findIndex((line) => line.trim() !== "");
  const rest = start === -1 ? [] : body.slice(start);
  const end = rest.findIndex((line) => line.trim() === "");
  const block = end === -1 ? rest : rest.slice(0, end);
  const summary = end === -1 ? "" : rest.slice(end).join("\n").trim();
  const fields = new Map<string, string>();
  for (const line of block) {
    const match = /^- ([A-Za-z]+):\s*(.*)$/.exec(line);
    if (match?.[1] !== undefined && !fields.has(match[1])) {
      fields.set(match[1], (match[2] ?? "").trim());
    }
  }
  return { fields, summary };
}

function oneOf<T extends string>(
  allowed: readonly T[],
  value: string | undefined,
): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

export async function recordedOutcomeOf(
  repo: Pick<IdeaRepository, "get" | "source">,
  ref: string,
): Promise<RecordedOutcome | undefined> {
  const record = await repo.get(ref);
  const section = outcomeSection(await repo.source(record));
  if (section === undefined) {
    return undefined;
  }
  const { fields, summary } = sectionParts(section);
  const result = oneOf(RESULTS, fields.get("Result"));
  const kind = oneOf(OUTCOME_KINDS, fields.get("Kind"));
  const source = oneOf(OUTCOME_SOURCES, fields.get("Source"));
  if (result === undefined || kind === undefined || source === undefined) {
    return undefined;
  }
  const flag = fields.get("Flag");
  const environment = fields.get("Environment");
  return {
    idea: record.number,
    path: record.path,
    result,
    kind,
    source,
    ...(flag === undefined ? {} : { flag }),
    ...(environment === undefined ? {} : { environment }),
    evidence: fields.get("Evidence") ?? "",
    recorded: fields.get("Recorded") ?? "",
    summary,
  };
}

export function recordedOutcomeReader(
  fs: FileSystem,
  clock: Clock,
  root: string,
): (ref: string) => Promise<RecordedOutcome | undefined> {
  const repo = new IdeaRepository(fs, clock, root);
  return (ref) => recordedOutcomeOf(repo, ref);
}
