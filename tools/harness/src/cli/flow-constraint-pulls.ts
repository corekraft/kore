// The pull requests the flow limits count, read from GitHub: the open ones and those closed since the day before as-of, each with its labels and submitted reviews. Read-only: two `gh pr list` calls through the injected runner. The flow domain takes these as plain values (flow/flow-limits.ts).
import type { PullRequestFacts, ReviewFact } from "../flow/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";

const REPO = "corekraft/kore";
/** The most one `gh pr list` call returns; a listing at this size may be missing some. */
const LISTING_LIMIT = 1000;
const FIELDS = "number,createdAt,closedAt,mergedAt,labels,reviews";
const DAY_MS = 86_400_000;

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

/** The label names a pull request carries. */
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

/** One pull request's facts, or undefined when gh printed no number or creation time for it. */
function factsOf(raw: Raw): PullRequestFacts | undefined {
  const number = raw["number"];
  const createdAt = dateOf(raw["createdAt"]);
  if (typeof number !== "number" || createdAt === undefined) {
    return undefined;
  }
  const closedAt = dateOf(raw["closedAt"]) ?? dateOf(raw["mergedAt"]);
  return {
    number,
    createdAt,
    ...(closedAt === undefined ? {} : { closedAt }),
    labels: labelsOf(raw),
    reviews: reviewsOf(raw),
  };
}

/** One `gh pr list` call's entries, or the message saying why it could not be read. */
async function listing(
  runner: Runner,
  args: string[],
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
    return `gh pr list returned ${LISTING_LIMIT} pull requests, the most one listing returns, so the flow limits would miss some. Rerun with a later --as-of.`;
  }
  return value.map(asRecord);
}

/**
 * The pull requests open at as-of or closed since its day, each once. Open at as-of is decided by the flow domain, from these
 * times; a refusal from gh comes back as an error.
 */
export async function pullRequestsOf(
  context: CommandContext,
  asOf: Date,
): Promise<PullRequestFacts[] | { error: string }> {
  const { runner } = context.deps;
  const since = new Date(asOf.getTime() - DAY_MS).toISOString().slice(0, 10);
  const open = await listing(runner, ["--state", "open"]);
  if (typeof open === "string") {
    return { error: open };
  }
  const closed = await listing(runner, [
    "--state",
    "closed",
    "--search",
    `closed:>=${since}`,
  ]);
  if (typeof closed === "string") {
    return { error: closed };
  }
  const byNumber = new Map<number, PullRequestFacts>();
  for (const raw of [...open, ...closed]) {
    const facts = factsOf(raw);
    if (facts !== undefined && !byNumber.has(facts.number)) {
      byNumber.set(facts.number, facts);
    }
  }
  return [...byNumber.values()];
}
