import type { Clock, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { CALL_LIMIT_MS, limitedRunner, TIMED_OUT } from "./call-limit.js";
import {
  hasVerdict,
  type EnvState,
  type FactoryParts,
  type MainRun,
} from "./factory-record.js";
import type { Fetch } from "./ingest.js";
import { hcFailure } from "./lane-publish.js";
import { mainStateOf } from "./main-reading.js";
import { TILES_TIMEOUT_MS } from "./tiles-probe.js";

type WaitingItem = FactoryParts["waiting"][number];

const REPO = "corekraft/kore";
const CALL_GAP_MS = 2000;
const HOUR_MS = 3_600_000;
const FIRST_RUN_LIMIT = 20;
const FILTERED_RUN_CAP = 1000;
const ENV_URLS = {
  nonprod: "https://undercurrent.platform.nonprod.corekraft.ca/api/tiles",
  prod: "https://undercurrent.platform.corekraft.ca/api/tiles",
};
const WAITING = `states: OPEN, labels: ["ready-for-human"], first: 10, orderBy: { field: CREATED_AT, direction: ASC }) { nodes { title url state labels(first: 20) { nodes { name } } } }`;

export interface FactoryReadInput {
  runner: Runner;
  clock: Pick<Clock, "now" | "sleep">;
  terminals: Pick<Terminals, "list">;
  fetch: Fetch;
  localHost: string;
  root: string;
}

interface Answer {
  data: {
    repository: {
      defaultBranchRef: { target: { oid: string } };
      latestRelease: FactoryParts["latestRelease"];
      waitingIssues: { nodes: WaitingItem[] };
      waitingPulls: { nodes: WaitingItem[] };
      tierLabels: { nodes: FactoryParts["totals"]["tierLabels"] };
      openPulls: { totalCount: number };
    };
    over2h: { issueCount: number };
    merged24h: { issueCount: number };
  };
}

function queryOf(now: Date): string {
  const ago = (hours: number) =>
    `${new Date(now.getTime() - hours * HOUR_MS).toISOString().slice(0, 19)}Z`;
  const count = (filter: string) =>
    `search(type: ISSUE, query: "repo:${REPO} is:pr ${filter}") { issueCount }`;
  return `query { repository(owner: "corekraft", name: "kore") {
  defaultBranchRef { target { oid } }
  latestRelease { tagName publishedAt }
  waitingIssues: issues(${WAITING}
  waitingPulls: pullRequests(${WAITING}
  tierLabels: labels(first: 100, query: "tier:") { nodes { name issues(states: OPEN) { totalCount } } }
  openPulls: pullRequests(states: OPEN) { totalCount }
}
over2h: ${count(`is:open created:<${ago(2)}`)}
merged24h: ${count(`is:merged merged:>=${ago(24)}`)}
}`;
}

async function listedRunsOf(
  input: FactoryReadInput,
  workflow: string,
  event: string[],
  limit: number,
): Promise<MainRun[] | string> {
  await input.clock.sleep(CALL_GAP_MS);
  const run = await input.runner.run(
    "gh",
    [
      "run",
      "list",
      "--repo",
      REPO,
      "--workflow",
      workflow,
      ...event,
      "--branch",
      "main",
      "--status",
      "completed",
      "--limit",
      String(limit),
      "--json",
      "databaseId,status,conclusion,updatedAt",
    ],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (run.code === TIMED_OUT) {
    return `gh did not answer in 60 seconds, so the ${workflow} runs of main are not known. Run \`gh auth status\`, then run the command again.`;
  }
  return run.code === 0
    ? (JSON.parse(run.stdout) as MainRun[])
    : `gh could not list the ${workflow} runs of main: ${run.stderr.trim()}. Run \`gh auth status\`, then run the command again.`;
}

async function completedRunsOf(
  input: FactoryReadInput,
  workflow: string,
  event: string[],
): Promise<MainRun[] | string> {
  const runs = await listedRunsOf(input, workflow, event, FIRST_RUN_LIMIT);
  if (
    typeof runs === "string" ||
    runs.length < FIRST_RUN_LIMIT ||
    runs.some(hasVerdict)
  ) {
    return runs;
  }
  return listedRunsOf(input, workflow, event, FILTERED_RUN_CAP);
}

async function envStateOf(url: string, fetch: Fetch): Promise<EnvState> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(TILES_TIMEOUT_MS),
    });
  } catch {
    return "unknown";
  }
  if (response.status >= 500) {
    return "down";
  }
  const body = (await response.json().catch(() => null)) as {
    seq?: unknown;
  } | null;
  return response.status === 200 && typeof body?.seq === "number"
    ? "up"
    : "unknown";
}

async function repositoryCountsOf(
  input: FactoryReadInput,
  now: Date,
): Promise<Answer["data"] | string> {
  const query = await input.runner.run(
    "gh",
    ["api", "graphql", "-f", `query=${queryOf(now)}`],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (query.code === TIMED_OUT) {
    return "gh did not answer in 60 seconds, so the GitHub query for the factory record has no result. Run `gh auth status`, then run the command again.";
  }
  return query.code === 0
    ? (JSON.parse(query.stdout) as Answer).data
    : `The GitHub query for the factory record failed: ${query.stderr.trim()}. Run \`gh auth status\`, then run the command again.`;
}

export async function factoryPartsOf(
  input: FactoryReadInput,
): Promise<FactoryParts | string> {
  const now = input.clock.now();
  const counted = await repositoryCountsOf(input, now);
  if (typeof counted === "string") {
    return counted;
  }
  const { repository, over2h, merged24h } = counted;
  const headSha = repository.defaultBranchRef.target.oid;
  const fullRuns = await completedRunsOf(input, "full.yml", []);
  if (typeof fullRuns === "string") {
    return fullRuns;
  }
  const event = ["--event", "push"];
  const pushRuns = await completedRunsOf(input, "check.yml", event);
  if (typeof pushRuns === "string") {
    return pushRuns;
  }
  const runner = limitedRunner(input.runner);
  const read = await mainStateOf({ ...input, runner }, REPO, headSha);
  const terminals = await input.terminals.list({ withoutLabels: true });
  if ("error" in terminals) {
    return hcFailure("list the terminals", terminals);
  }
  const nonprod = await envStateOf(ENV_URLS.nonprod, input.fetch);
  const prod = await envStateOf(ENV_URLS.prod, input.fetch);
  return {
    observedAt: now.toISOString(),
    main: { headSha, ...read, fullRuns, pushRuns },
    envs: { nonprod, prod },
    latestRelease: repository.latestRelease,
    waiting: [
      ...repository.waitingIssues.nodes,
      ...repository.waitingPulls.nodes,
    ],
    totals: {
      openPulls: repository.openPulls.totalCount,
      openPullsOver2h: over2h.issueCount,
      merged24h: merged24h.issueCount,
      tierLabels: repository.tierLabels.nodes,
    },
    terminals,
    localHost: input.localHost,
  };
}
