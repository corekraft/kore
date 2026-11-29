// The pull requests the flow limits count, read from GitHub: the open ones and those closed since the day before as-of, each with the labels of the issues it refs and its submitted reviews. Read-only: two `gh pr list` calls, then one `gh issue view` per issue a pull request refs, through the injected runner. The flow domain takes these as plain values (flow/flow-limits.ts).
import type { PullRequestFacts, ReviewFact } from "../flow/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";

const REPO = "corekraft/kore";
/** The most one `gh pr list` call returns; a listing at this size may be missing some. */
const LISTING_LIMIT = 1000;
const FIELDS = "number,createdAt,closedAt,mergedAt,reviews,body";
const DAY_MS = 86_400_000;
/** An issue a pull request refs: its Refs, Closes or Fixes line names it, as the lanes domain reads it. */
const REFERENCE = /(?:Refs|Closes|Fixes) #(\d+)/g;
const OPEN_AT_LIMIT = `gh pr list returned ${LISTING_LIMIT} open pull requests, the most one listing returns, so the flow limits would miss some. The open listing ignores --as-of, so a later --as-of does not help: it needs paging or a narrower search.`;
const CLOSED_AT_LIMIT = `gh pr list returned ${LISTING_LIMIT} pull requests, the most one listing returns, so the flow limits would miss some. Rerun with a later --as-of.`;

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw =>
  typeof value === "object" && value !== null ? (value as Raw) : {};

const dateOf = (value: unknown): Date | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time);
};

/** The label names an object carries. */
function labelsOf(raw: Raw): string[] {
  const labels = Array.isArray(raw["labels"]) ? raw["labels"] : [];
  return labels
    .map((label) => asRecord(label)["name"])
    .filter((name): name is string => typeof name === "string");
}

/** The reviews submitted at a time; a pending review has none and is left out. */
function reviewsOf(raw: Raw): ReviewFact[] {
  const reviews = Array.isArray(raw["reviews"]) ? raw["reviews"] : [];
  return reviews.flatMap((review): ReviewFact[] => {
    const fields = asRecord(review);
    const state = fields["state"];
    const submittedAt = dateOf(fields["submittedAt"]);
    return typeof state === "string" && submittedAt !== undefined
      ? [{ state, submittedAt }]
      : [];
  });
}

/** The issue numbers a pull request's body refs, each once, in the order the body names them. */
function refsOf(raw: Raw): number[] {
  const body = typeof raw["body"] === "string" ? raw["body"] : "";
  return [
    ...new Set([...body.matchAll(REFERENCE)].map((match) => Number(match[1]))),
  ];
}

/** One pull request's facts, or undefined when gh printed no number or creation time for it. */
function factsOf(
  raw: Raw,
  labelsByIssue: Map<number, string[]>,
): PullRequestFacts | undefined {
  const number = raw["number"];
  const createdAt = dateOf(raw["createdAt"]);
  if (typeof number !== "number" || createdAt === undefined) {
    return undefined;
  }
  const closedAt = dateOf(raw["closedAt"]) ?? dateOf(raw["mergedAt"]);
  const issueLabels = refsOf(raw).flatMap(
    (issue) => labelsByIssue.get(issue) ?? [],
  );
  return {
    number,
    createdAt,
    ...(closedAt === undefined ? {} : { closedAt }),
    issueLabels: [...new Set(issueLabels)],
    reviews: reviewsOf(raw),
  };
}

/** One `gh pr list` call's entries, or the message saying why it could not be read; a listing at the limit gets `atLimit`. */
export async function listing(
  runner: Runner,
  args: string[],
  atLimit: string,
): Promise<Raw[] | string> {
  const found = await runner.run("gh", [
    "pr",
    "list",
    "--repo",
    REPO,
    "--limit",
    String(LISTING_LIMIT),
    "--json",
    FIELDS,
    ...args,
  ]);
  if (found.code !== 0) {
    const text = `${found.stderr}${found.stdout}`.trim();
    return `gh pr list failed: ${text === "" ? `exit code ${found.code}` : text}. Is gh installed and logged in (gh auth status)?`;
  }
  let value: unknown;
  try {
    value = JSON.parse(found.stdout);
  } catch {
    return "gh pr list did not print JSON; the gh version may have changed its output.";
  }
  if (!Array.isArray(value)) {
    return "gh pr list did not print a JSON list; the gh version may have changed its output.";
  }
  if (value.length >= LISTING_LIMIT) {
    return atLimit;
  }
  return value.map(asRecord);
}

/** The labels of each issue, one `gh issue view` per issue, all in flight together; the first refusal in issue order stands. */
async function issueLabelsOf(
  runner: Runner,
  numbers: number[],
): Promise<Map<number, string[]> | string> {
  const reads = await Promise.all(
    numbers.map(async (number) => ({
      number,
      found: await runner.run("gh", [
        "issue",
        "view",
        String(number),
        "--repo",
        REPO,
        "--json",
        "number,labels",
      ]),
    })),
  );
  const labelsByIssue = new Map<number, string[]>();
  for (const { number, found } of reads) {
    if (found.code !== 0) {
      const text = `${found.stderr}${found.stdout}`.trim();
      return `gh issue view #${number} failed: ${text === "" ? `exit code ${found.code}` : text}. Check gh auth status, or the Refs, Closes or Fixes line that names #${number}, then rerun.`;
    }
    let view: unknown;
    try {
      view = JSON.parse(found.stdout);
    } catch {
      return `gh issue view did not print JSON for #${number}; the gh version may have changed its output.`;
    }
    labelsByIssue.set(number, labelsOf(asRecord(view)));
  }
  return labelsByIssue;
}

/**
 * The pull requests open at as-of or closed since its day, each once, with the labels of the issues each refs. Open at as-of is
 * decided by the flow domain, from these times; a refusal from gh comes back as an error.
 */
export async function pullRequestsOf(
  context: CommandContext,
  asOf: Date,
): Promise<PullRequestFacts[] | { error: string }> {
  const { runner } = context.deps;
  const since = new Date(asOf.getTime() - DAY_MS).toISOString().slice(0, 10);
  const open = await listing(runner, ["--state", "open"], OPEN_AT_LIMIT);
  if (typeof open === "string") {
    return { error: open };
  }
  const closed = await listing(
    runner,
    ["--state", "closed", "--search", `closed:>=${since}`],
    CLOSED_AT_LIMIT,
  );
  if (typeof closed === "string") {
    return { error: closed };
  }
  const rows = [...open, ...closed];
  const labelsByIssue = await issueLabelsOf(runner, [
    ...new Set(rows.flatMap((raw) => refsOf(raw))),
  ]);
  if (typeof labelsByIssue === "string") {
    return { error: labelsByIssue };
  }
  const byNumber = new Map<number, PullRequestFacts>();
  for (const raw of rows) {
    const facts = factsOf(raw, labelsByIssue);
    if (facts !== undefined && !byNumber.has(facts.number)) {
      byNumber.set(facts.number, facts);
    }
  }
  return [...byNumber.values()];
}
