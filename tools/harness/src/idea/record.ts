import { IdeaError } from "./error.js";
import { readGuard, renderGuard } from "./guard.js";
import { readTier, renderTier, type Tier } from "./tier.js";

export { withIssue } from "./issue-line.js";

export const SAFETY_PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
  "expand-contract",
  "staged-release",
] as const;

export interface Hypothesis {
  metric: string;
  direction: "up" | "down";
  window: string;
  tier?: Tier;
  guardMetric?: string;
}

const DIRECTIONS = ["up", "down"] as const;
const WINDOW = /^[1-9]\d*d$/;

export interface IdeaRecord {
  number: string;
  slug: string;
  path: string;
  title: string;
  summary: string;
  hypothesis: string;
  expectedOutcome: string;
  measurement: string;
  safetyPattern: string;
  date: string;
  outcome?: string;
  issue?: string;
  parent?: string;
  harness?: Hypothesis;
}

export { IdeaError };

export const IDEA_FILE = /^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

const HYPOTHESIS_KEYS = [
  "hypothesis-metric",
  "hypothesis-direction",
  "hypothesis-window",
] as const;

const REQUIRED = [
  ["summary", "summary"],
  ["hypothesis", "hypothesis"],
  ["expected-outcome", "expectedOutcome"],
  ["measurement", "measurement"],
  ["safety-pattern", "safetyPattern"],
  ["date", "date"],
] as const;

function frontmatter(text: string): Map<string, string> | null {
  const lines = text.split("\n");
  if (lines[0] !== "---") {
    return null;
  }
  const keys = new Map<string, string>();
  for (const line of lines.slice(1)) {
    if (line === "---") {
      return keys;
    }
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (match?.[1] !== undefined) {
      keys.set(match[1], (match[2] ?? "").trim());
    }
  }
  return null;
}

export function parseIdea(path: string, text: string): IdeaRecord {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const name = IDEA_FILE.exec(file);
  if (name?.[1] === undefined || name[2] === undefined) {
    throw new IdeaError(
      `${path} is not named NNNN-slug.md; rename it to a four-digit number and a lowercase slug.`,
    );
  }
  const keys = frontmatter(text);
  if (keys === null) {
    throw new IdeaError(
      `${path} has no frontmatter; start it with --- and the idea fields (see \`harness idea new --help\`).`,
    );
  }
  const missing = REQUIRED.filter(([key]) => !keys.get(key)).map(([k]) => k);
  if (missing.length > 0) {
    throw new IdeaError(
      `${path} is missing frontmatter ${missing.join(", ")}; add each as a key: value line.`,
    );
  }
  const get = (key: string): string => keys.get(key) ?? "";
  const harness = readHarness(path, get);
  const heading = /^# Idea \d{4}: (.+)$/m.exec(text)?.[1];
  const record: IdeaRecord = {
    number: name[1],
    slug: name[2],
    path,
    title: heading ?? get("summary"),
    summary: get("summary"),
    hypothesis: get("hypothesis"),
    expectedOutcome: get("expected-outcome"),
    measurement: get("measurement"),
    safetyPattern: get("safety-pattern"),
    date: get("date"),
    ...(harness === undefined ? {} : { harness }),
  };
  for (const key of ["outcome", "issue", "parent"] as const) {
    if (get(key) !== "") {
      record[key] = get(key);
    }
  }
  return record;
}

function readHarness(
  path: string,
  get: (key: string) => string,
): Hypothesis | undefined {
  if (get("kind") !== "harness") {
    return undefined;
  }
  const missing = HYPOTHESIS_KEYS.filter((key) => get(key) === "");
  if (missing.length > 0) {
    throw new IdeaError(
      `${path} is a harness idea missing frontmatter ${missing.join(", ")}; add each as a key: value line.`,
    );
  }
  const direction = DIRECTIONS.find((d) => d === get("hypothesis-direction"));
  if (direction === undefined) {
    throw new IdeaError(
      `${path} has hypothesis-direction ${get("hypothesis-direction")}; use up or down.`,
    );
  }
  return {
    metric: get("hypothesis-metric"),
    direction,
    window: get("hypothesis-window"),
    ...readTier(get),
    ...readGuard(get),
  };
}

export function harnessHypothesis(
  flags: {
    kind?: string | undefined;
    metric?: string | undefined;
    direction?: string | undefined;
    window?: string | undefined;
  },
  metrics: readonly string[],
): Hypothesis | undefined {
  const { kind, metric, direction, window } = flags;
  if (kind === undefined) {
    const stray = (["metric", "direction", "window"] as const).find(
      (flag) => flags[flag] !== undefined,
    );
    if (stray !== undefined) {
      throw new IdeaError(
        `--${stray} needs --kind harness; add it, or leave the hypothesis flags out.`,
      );
    }
    return undefined;
  }
  if (kind !== "harness") {
    throw new IdeaError(
      `--kind "${kind}" is not recognised; use harness, or leave it out.`,
    );
  }
  const missing = (["metric", "direction", "window"] as const).filter(
    (flag) => flags[flag] === undefined,
  );
  if (missing.length > 0) {
    throw new IdeaError(
      `A harness idea is missing ${missing.map((f) => `--${f}`).join(", ")}; pass each, e.g. --metric friction.total --direction down --window 14d.`,
    );
  }
  if (metric === undefined || !metrics.includes(metric)) {
    throw new IdeaError(
      `--metric "${metric}" is not a flow report metric; use one of ${metrics.join(", ")} (see \`harness flow report --json\`).`,
    );
  }
  const way = DIRECTIONS.find((d) => d === direction);
  if (way === undefined) {
    throw new IdeaError(`--direction "${direction}" is not up or down.`);
  }
  if (window === undefined || !WINDOW.test(window)) {
    throw new IdeaError(
      `--window "${window}" is not a number of days such as 14d.`,
    );
  }
  return { metric, direction: way, window };
}

export function scalar(flag: string, value: string | undefined): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (text === "") {
    throw new IdeaError(`Missing --${flag}; pass a non-empty value.`);
  }
  if (/^[[{|>&*!-]/.test(text)) {
    throw new IdeaError(
      `--${flag} must not start with "${text.slice(0, 1)}"; frontmatter holds plain text, so reword it.`,
    );
  }
  return text;
}

export interface NewIdea {
  title: string;
  summary: string;
  hypothesis: string;
  expectedOutcome: string;
  measurement: string;
  safetyPattern: string;
  issue?: string;
  parent?: string;
  harness?: Hypothesis;
}

export function renderIdea(
  number: string,
  date: string,
  idea: NewIdea,
): string {
  const lines = [
    "---",
    `summary: ${idea.summary}`,
    `hypothesis: ${idea.hypothesis}`,
    `expected-outcome: ${idea.expectedOutcome}`,
    `measurement: ${idea.measurement}`,
    `safety-pattern: ${idea.safetyPattern}`,
    `date: ${date}`,
  ];
  if (idea.harness !== undefined) {
    lines.push(
      "kind: harness",
      `hypothesis-metric: ${idea.harness.metric}`,
      `hypothesis-direction: ${idea.harness.direction}`,
      `hypothesis-window: ${idea.harness.window}`,
      ...renderTier(idea.harness.tier),
      ...renderGuard(idea.harness),
    );
  }
  if (idea.issue !== undefined) {
    lines.push(`issue: ${idea.issue}`);
  }
  if (idea.parent !== undefined) {
    lines.push(`parent: ${idea.parent}`);
  }
  lines.push("---", "", `# Idea ${number}: ${idea.title}`, "");
  return lines.join("\n");
}

const OUTCOME_HEADING = "## Outcome";

function outcomeRange(lines: string[]): [number, number] | undefined {
  const start = lines.findIndex((l) => l.trimEnd() === OUTCOME_HEADING);
  if (start === -1) {
    return undefined;
  }
  const end = lines.findIndex((l, i) => i > start && /^#{1,2} /.test(l));
  return [start, end === -1 ? lines.length : end];
}

export function outcomeSection(text: string): string | undefined {
  const lines = text.split("\n");
  const range = outcomeRange(lines);
  return range === undefined
    ? undefined
    : lines
        .slice(...range)
        .join("\n")
        .replace(/\r/g, "")
        .trim();
}

export function withoutOutcome(text: string): string {
  const lines = text.split("\n");
  const range = outcomeRange(lines);
  return range === undefined
    ? text
    : [...lines.slice(0, range[0]), ...lines.slice(range[1])]
        .join("\n")
        .trimEnd();
}

export function withOutcome(
  text: string,
  result: string,
  section: string,
): string {
  const lines = text.split("\n");
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end === -1) {
    throw new IdeaError(
      "The idea has no frontmatter to record the outcome in.",
    );
  }
  lines.splice(end, 0, `outcome: ${result}`);
  return `${lines.join("\n").trimEnd()}\n\n${section.trim()}\n`;
}
