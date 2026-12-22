import { join } from "node:path";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import {
  cockpitOf,
  freeTextsOf,
  holdsPathOrAddress,
  laneRecordOf,
  LEAD,
  pullsOf,
  writersOf,
  type LaneParts,
  type PullNode,
  type SessionFact,
} from "./lane-record.js";
import type { Outcome } from "./publish.js";

const REPO = "corekraft/kore";
const WORKFLOW = "cockpit-lane-post.yml";
const POST_GAP_MS = 600_000;
const CALL_GAP_MS = 2000;
const SCHEMA_DIR = "apps/undercurrent/schema";
const PULL_FIELDS =
  "number title url headRefName isCrossRepository commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }";
const NEWEST = "orderBy: { field: UPDATED_AT, direction: DESC }";
const QUERY = `query { repository(owner: "corekraft", name: "kore") {
  open: pullRequests(states: OPEN, first: 100, ${NEWEST}) { nodes { ${PULL_FIELDS} } }
  merged: pullRequests(states: MERGED, first: 50, ${NEWEST}) { nodes { headRefName } }
} }`;

export interface LanePublishInput {
  fs: Pick<
    FileSystem,
    "readFile" | "writeFile" | "remove" | "exists" | "mtimeMs"
  >;
  runner: Runner;
  clock: Clock;
  terminals: Pick<Terminals, "list">;
  sessionOf(name: string): Promise<SessionFact | undefined>;
  root: string;
  stateRoot: string;
  lanesDir: string;
  dryRun: boolean;
}

interface PullAnswer {
  data: {
    repository: {
      open: { nodes: PullNode[] };
      merged: { nodes: { headRefName: string }[] };
    };
  };
}

const refused = (line: string): Outcome => ({
  ok: false,
  stderr: [`${line}\n`],
});

async function partsOf(input: LanePublishInput): Promise<LaneParts | string> {
  const observedAt = input.clock.now();
  const state = join(input.lanesDir, `${LEAD}.state`);
  const handoff = join(input.lanesDir, `${LEAD}.handoff.md`);
  for (const path of [state, handoff]) {
    if (!(await input.fs.exists(path))) {
      return `There is no file ${path}. Pass --lanes-dir with the folder that holds ${LEAD}.state and ${LEAD}.handoff.md.`;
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
  const query = await input.runner.run("gh", [
    "api",
    "graphql",
    "-f",
    `query=${QUERY}`,
  ]);
  if (query.code !== 0) {
    return "The GitHub pull query failed. Run `gh auth status`, then run the command again.";
  }
  const { open, merged } = (JSON.parse(query.stdout) as PullAnswer).data
    .repository;
  const terminals = await input.terminals.list({ withoutLabels: true });
  if ("error" in terminals) {
    const { message, hint = "Run `hc ls`" } = terminals.error;
    return `hc could not list the terminals: ${message}. ${hint}, then run the command again.`;
  }
  const writers = await writersOf(
    terminals,
    (name) => input.sessionOf(name),
    new Set(merged.nodes.map((each) => each.headRefName)),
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

async function checkedFile(
  input: LanePublishInput,
  name: string,
  value: unknown,
  args: (path: string) => string[],
) {
  const path = join(input.root, ".kore/cockpit", name);
  await input.fs.writeFile(path, JSON.stringify(value));
  const result = await input.runner.run("node", args(path));
  await input.fs.remove(path);
  return result;
}

async function redactionRefusal(
  input: LanePublishInput,
  parts: LaneParts,
): Promise<string | undefined> {
  const texts = freeTextsOf(parts);
  const check = await checkedFile(
    input,
    "lane-redaction.json",
    { owner: texts.map(([, text]) => ({ text })) },
    (path) => [
      join(input.root, SCHEMA_DIR, "check-factory-redaction.mjs"),
      path,
    ],
  );
  const named = new Set(
    [...check.stderr.matchAll(/^\$\.owner\[(\d+)\]\.text$/gm)].map((match) =>
      Number(match[1]),
    ),
  );
  if (check.code !== 0 && named.size === 0) {
    return `check-factory-redaction.mjs exited ${check.code} and named no field, so nothing is posted. Run \`node ${SCHEMA_DIR}/check-factory-redaction.mjs <record-file>\` in this checkout to see why.`;
  }
  const fields = texts
    .filter(([, text], index) => named.has(index) || holdsPathOrAddress(text))
    .map(([pointer]) => pointer);
  return fields.length === 0
    ? undefined
    : `The lane record is not clean. Nothing is posted. Fix the source of each field, a line under \`## Cockpit\` or a pull title:\n${fields.join("\n")}`;
}

async function dispatched(
  input: LanePublishInput,
  record: unknown,
): Promise<Outcome> {
  const stamp = join(input.stateRoot, ".kore/cockpit/lane-posted-at");
  const now = input.clock.now();
  if (await input.fs.exists(stamp)) {
    const last = await input.fs.readFile(stamp);
    const next = Date.parse(last) + POST_GAP_MS;
    if (now.getTime() < next) {
      return refused(
        `The last lane post was at ${last}. A lane posts at most once in 10 minutes. Run the command again after ${new Date(next).toISOString()}.`,
      );
    }
  }
  await input.clock.sleep(CALL_GAP_MS);
  const run = await input.runner.run("gh", [
    "workflow",
    "run",
    WORKFLOW,
    "--repo",
    REPO,
    "--ref",
    "main",
    "-f",
    `record=${JSON.stringify(record)}`,
  ]);
  if (run.code !== 0) {
    return refused(
      `gh did not dispatch ${WORKFLOW}: ${run.stderr.trim()} Run \`gh auth status\`, then run the command again.`,
    );
  }
  await input.fs.writeFile(stamp, now.toISOString());
  return {
    ok: true,
    stdout: `Dispatched ${WORKFLOW}. Read the status of the post with \`gh run list --workflow ${WORKFLOW}\`.\n`,
  };
}

export async function lanePublishOf(input: LanePublishInput): Promise<Outcome> {
  const parts = await partsOf(input);
  if (typeof parts === "string") {
    return refused(parts);
  }
  const unclean = await redactionRefusal(input, parts);
  if (unclean !== undefined) {
    return refused(unclean);
  }
  const record = laneRecordOf(parts);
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
  if (schema.code !== 0) {
    return { ok: false, stderr: [schema.stderr] };
  }
  return input.dryRun
    ? { ok: true, stdout: `${JSON.stringify(record, null, 2)}\n` }
    : dispatched(input, record);
}
