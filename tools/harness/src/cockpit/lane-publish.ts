import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { CALL_LIMIT_MS, TIMED_OUT } from "./call-limit.js";
import { titlesHeldOf } from "./held-titles.js";
import {
  cockpitOf,
  freeTextsOf,
  refusedGroupsOf,
  laneRecordOf,
  LEAD,
  pullsOf,
  writersOf,
  type LaneParts,
  type PullNode,
  type SessionFact,
} from "./lane-record.js";
import { REWORD_FIX } from "./redaction.js";

export const SCHEMA_DIR = "apps/undercurrent/schema";
const PULL_FIELDS =
  "number title url headRefName isCrossRepository commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }";
const NEWEST = "orderBy: { field: UPDATED_AT, direction: DESC }";
const QUERY = `query { repository(owner: "corekraft", name: "kore") {
  open: pullRequests(states: OPEN, first: 100, ${NEWEST}) { nodes { ${PULL_FIELDS} } }
  merged: pullRequests(states: MERGED, first: 50, ${NEWEST}) { nodes { headRefName } }
} }`;

export interface LaneReadInput {
  fs: Pick<
    FileSystem,
    "readFile" | "writeFile" | "remove" | "exists" | "mtimeMs"
  >;
  runner: Runner;
  clock: Pick<Clock, "now">;
  terminals: Pick<Terminals, "list" | "get">;
  sessionOf(name: string): Promise<SessionFact | undefined>;
  root: string;
  lanesDir: string;
}

export type CheckedLaneRecord =
  | {
      ok: true;
      record: ReturnType<typeof laneRecordOf>;
      notices: string[];
    }
  | { ok: false; stderr: string[] };

interface PullAnswer {
  data: {
    repository: {
      open: { nodes: PullNode[] };
      merged: { nodes: { headRefName: string }[] };
    };
  };
}

const refused = (line: string): CheckedLaneRecord => ({
  ok: false,
  stderr: [`${line}\n`],
});

export function hcFailure(action: string, { error }: TerminalError): string {
  const { message, hint = "Run `hc ls`" } = error;
  return `hc could not ${action}: ${message}. ${hint}, then run the command again.`;
}

async function detailedOf(
  terminals: readonly Terminal[],
  get: Terminals["get"],
  named: ReadonlySet<string>,
): Promise<Terminal[] | string> {
  const detailed = [];
  for (const each of terminals) {
    if (each.state !== "live" || !named.has(each.name ?? "")) {
      detailed.push(each);
      continue;
    }
    const full = await get(each.id);
    if (!("error" in full)) {
      detailed.push(full);
    } else if (full.error.kind !== "not-found") {
      return hcFailure("read a terminal that a `Writer` line names", full);
    }
  }
  return detailed;
}

async function repositoryOf(
  runner: Runner,
): Promise<PullAnswer["data"]["repository"] | string> {
  const query = await runner.run(
    "gh",
    ["api", "graphql", "-f", `query=${QUERY}`],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (query.code === TIMED_OUT) {
    return "gh did not answer in 60 seconds, so the pull requests of the lane are not read. Run `gh auth status`, then run the command again.";
  }
  return query.code === 0
    ? (JSON.parse(query.stdout) as PullAnswer).data.repository
    : `The GitHub pull query failed: ${query.stderr.trim()}. Run the command again after you fix that cause. If gh says that it is not signed in, run \`gh auth status\`.`;
}

async function partsOf(input: LaneReadInput): Promise<LaneParts | string> {
  const observedAt = input.clock.now();
  const state = join(input.lanesDir, `${LEAD}.state`);
  const handoff = join(input.lanesDir, "handoff", `${LEAD}.md`);
  for (const path of [state, handoff]) {
    if (!(await input.fs.exists(path))) {
      return `There is no file ${path}. Pass --lanes-dir with the folder that holds ${LEAD}.state and handoff/${LEAD}.md.`;
    }
  }
  const cockpit = cockpitOf(
    await input.fs.readFile(handoff),
    handoff,
    observedAt,
  );
  if (typeof cockpit === "string") {
    return cockpit;
  }
  const repository = await repositoryOf(input.runner);
  if (typeof repository === "string") {
    return repository;
  }
  const { open, merged } = repository;
  const terminals = await input.terminals.list({ withoutLabels: true });
  if ("error" in terminals) {
    return hcFailure("list the terminals", terminals);
  }
  const detailed = await detailedOf(
    terminals,
    (id) => input.terminals.get(id),
    cockpit.writers,
  );
  if (typeof detailed === "string") {
    return detailed;
  }
  const writers = await writersOf(
    detailed,
    (name) => input.sessionOf(name),
    new Set(merged.nodes.map((each) => each.headRefName)),
    cockpit.writers,
  );
  const heads = new Set([LEAD, ...writers.map((each) => each.name)]);
  const lastActivity = Math.max(
    await input.fs.mtimeMs(state),
    await input.fs.mtimeMs(handoff),
  );
  return {
    observedAt: observedAt.toISOString(),
    lastActivityAt: new Date(lastActivity).toISOString(),
    cockpit,
    pulls: pullsOf(open.nodes, heads, cockpit.waits),
    writers,
  };
}

export type CheckInput = Pick<LaneReadInput, "runner" | "root"> & {
  fs: Pick<LaneReadInput["fs"], "writeFile" | "remove">;
};

export async function checkedFile(
  input: CheckInput,
  name: string,
  value: unknown,
  args: (path: string) => string[],
) {
  const path = join(input.root, ".kore/cockpit", `${randomUUID()}-${name}`);
  await input.fs.writeFile(path, JSON.stringify(value));
  const command = args(path);
  const result = await input.runner.run("node", command, {
    timeoutMs: CALL_LIMIT_MS,
  });
  if (result.code === 0 || /^\$/m.test(result.stderr)) {
    await input.fs.remove(path);
    return result;
  }
  const script = basename(command[0]!);
  const cause =
    result.code === TIMED_OUT
      ? `node ${SCHEMA_DIR}/${script} did not answer in 60 seconds`
      : `${script} exited ${result.code} and named no field`;
  return {
    ...result,
    stderr: `${cause}, so nothing is posted. The file it checked is kept. Run \`node ${command.join(" ")}\` to see why, delete ${path}, then run the command again.\n`,
  };
}

export async function unsafeTextsOf(
  input: CheckInput,
  texts: readonly (readonly [string, string])[],
  name: string,
) {
  const check = await checkedFile(
    input,
    name,
    { owner: texts.map(([, text]) => ({ text })) },
    (path) => [
      join(input.root, SCHEMA_DIR, "check-factory-redaction.mjs"),
      "--host-rules",
      path,
    ],
  );
  if (check.code === TIMED_OUT) {
    return check.stderr.trim();
  }
  const named = new Set(
    [...check.stderr.matchAll(/^\$\.owner\[(\d+)\]\.text$/gm)].map((match) =>
      Number(match[1]),
    ),
  );
  if (check.code !== 0 && named.size === 0) {
    return check.stderr.trim();
  }
  return texts.flatMap(([pointer, text], index) => {
    const groups = refusedGroupsOf(text);
    if (named.has(index)) {
      groups.add("owner name or secret");
    }
    return ["path or address", "owner name or secret"]
      .filter((rule) => groups.has(rule))
      .map((rule) => ({ pointer, rule }));
  });
}

async function redactedPartsOf(
  input: LaneReadInput,
  parts: LaneParts,
): Promise<{ parts: LaneParts; notices: string[] } | string> {
  const unsafe = await unsafeTextsOf(
    input,
    freeTextsOf(parts),
    "lane-redaction.json",
  );
  if (typeof unsafe === "string") {
    return unsafe;
  }
  const { texts, notices, others } = titlesHeldOf(
    unsafe,
    /^\$\.pulls\[(\d+)\]\.title$/,
    (index) => parts.pulls[index]!.url,
  );
  const lines = [
    ...new Set(others.map(({ pointer, rule }) => `${pointer}: ${rule} rule`)),
  ];
  if (lines.length > 0) {
    return `The lane record is not clean. Nothing is posted. Fix the source of each field, a line under \`## Cockpit\` or a terminal name. ${REWORD_FIX}\n${lines.join("\n")}`;
  }
  const pulls = parts.pulls.map((pull, index) => ({
    ...pull,
    title: texts.get(index) ?? pull.title,
  }));
  return { parts: { ...parts, pulls }, notices };
}

export async function checkedLaneRecordOf(
  input: LaneReadInput,
): Promise<CheckedLaneRecord> {
  const parts = await partsOf(input);
  if (typeof parts === "string") {
    return refused(parts);
  }
  const redacted = await redactedPartsOf(input, parts);
  if (typeof redacted === "string") {
    return refused(redacted);
  }
  const record = laneRecordOf(redacted.parts);
  const schema = await checkedFile(
    input,
    "lane-record.json",
    record,
    (path) => [
      join(input.root, SCHEMA_DIR, "check-cli.mjs"),
      join(input.root, SCHEMA_DIR, "lane-record.schema.json"),
      path,
    ],
  );
  return schema.code === 0
    ? { ok: true, record, notices: redacted.notices }
    : { ok: false, stderr: [schema.stderr] };
}
