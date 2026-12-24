import { tierProblems } from "./tier-checks.js";
import { DATE, finding, frontmatter, type Finding } from "./markdown.js";

export const IDEA_NAME = /^docs\/ideas\/(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

const IDEA_REQUIRED = [
  "summary",
  "hypothesis",
  "expected-outcome",
  "measurement",
  "safety-pattern",
  "date",
];
const IDEA_OUTCOMES = ["confirmed", "refuted", "inconclusive"];
const SAFETY_PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
  "expand-contract",
  "staged-release",
];
const HARNESS_KIND = "harness";
const HYPOTHESIS_KEYS = [
  "hypothesis-metric",
  "hypothesis-direction",
  "hypothesis-window",
];
const DIRECTIONS = ["up", "down"];
const WINDOW = /^[1-9]\d*d$/;
const WORKFLOW_KEYS = [
  "status",
  "approval",
  "approved",
  "approved-by",
  "label",
  "labels",
  "assignee",
  "assignees",
  "state",
];

type Keys = Map<string, { value: string; line: number }>;

const onKey = (
  file: string,
  keys: Keys,
  key: string,
  message: string,
  fix: string,
): Finding => finding(file, keys.get(key)?.line ?? 1, message, fix);

function valueProblems(file: string, keys: Keys): Finding[] {
  const problems: Finding[] = [];
  const bad = (key: string, message: string, fix: string) =>
    problems.push(onKey(file, keys, key, message, fix));
  const oneOf = (key: string, allowed: string[]) => {
    const entry = keys.get(key);
    if (entry && !allowed.includes(entry.value)) {
      bad(
        key,
        `frontmatter ${key} is ${entry.value}`,
        `use one of ${allowed.join(", ")}`,
      );
    }
  };
  oneOf("safety-pattern", SAFETY_PATTERNS);
  oneOf("outcome", IDEA_OUTCOMES);
  const date = keys.get("date");
  if (date && !DATE.test(date.value)) {
    bad("date", `frontmatter date is ${date.value}`, "use a YYYY-MM-DD date");
  }
  for (const key of WORKFLOW_KEYS.filter((name) => keys.has(name))) {
    bad(
      key,
      `frontmatter ${key} is workflow state`,
      "the GitHub issue owns it, so remove the line",
    );
  }
  const issue = keys.get("issue");
  if (issue && !/^#?\d+$|^https:\/\/\S+$/.test(issue.value)) {
    bad(
      "issue",
      `frontmatter issue is ${issue.value}`,
      "use an issue number such as 185 or #185, or its URL",
    );
  }
  return problems;
}

function harnessProblems(
  file: string,
  keys: Keys,
  metrics: readonly string[],
): Finding[] {
  const kind = keys.get("kind");
  if (!kind) {
    return [];
  }
  if (kind.value !== HARNESS_KIND) {
    return [
      onKey(
        file,
        keys,
        "kind",
        `frontmatter kind is ${kind.value}`,
        `use ${HARNESS_KIND}, or remove the line`,
      ),
    ];
  }
  const problems = HYPOTHESIS_KEYS.filter((key) => !keys.has(key)).map((key) =>
    onKey(
      file,
      keys,
      "kind",
      `frontmatter ${key} is missing for a harness idea`,
      `add a ${key}: line`,
    ),
  );
  const metric = keys.get("hypothesis-metric");
  if (metric && !metrics.includes(metric.value)) {
    problems.push(
      onKey(
        file,
        keys,
        "hypothesis-metric",
        `frontmatter hypothesis-metric is ${metric.value}, which is not a flow report metric`,
        `use one of ${metrics.join(", ")} (see \`harness flow report --json\`)`,
      ),
    );
  }
  const direction = keys.get("hypothesis-direction");
  if (direction && !DIRECTIONS.includes(direction.value)) {
    problems.push(
      onKey(
        file,
        keys,
        "hypothesis-direction",
        `frontmatter hypothesis-direction is ${direction.value}`,
        "use up or down",
      ),
    );
  }
  const window = keys.get("hypothesis-window");
  if (window && !WINDOW.test(window.value)) {
    problems.push(
      onKey(
        file,
        keys,
        "hypothesis-window",
        `frontmatter hypothesis-window is ${window.value}`,
        "use a number of days such as 14d",
      ),
    );
  }
  return problems;
}

function parentProblems(
  file: string,
  keys: Keys,
  ideas: ReadonlyMap<string, string>,
): Finding[] {
  const parent = keys.get("parent");
  if (!parent || /^#\d+$/.test(parent.value)) {
    return [];
  }
  const number = /^(\d{4})(?:-[a-z0-9-]+)?$/.exec(parent.value)?.[1];
  if (number === undefined) {
    return [
      onKey(
        file,
        keys,
        "parent",
        `frontmatter parent is ${parent.value}`,
        "use an idea number such as 0001, or an issue such as #127",
      ),
    ];
  }
  return ideas.has(number)
    ? []
    : [
        onKey(
          file,
          keys,
          "parent",
          `frontmatter parent is ${parent.value}; idea ${number} does not exist`,
          "use an existing idea's number or an issue such as #127",
        ),
      ];
}

function outcomeProblems(
  file: string,
  markdown: string,
  keys: Keys,
): Finding[] {
  const heading = markdown
    .split("\n")
    .findIndex((l) => /^## Outcome\s*$/.test(l));
  const outcome = keys.get("outcome");
  if (outcome && heading === -1) {
    return [
      onKey(
        file,
        keys,
        "outcome",
        "frontmatter outcome has no ## Outcome section",
        "run `harness outcome record --idea " +
          `${Number(IDEA_NAME.exec(file)?.[1] ?? 0)}\`, or remove the line`,
      ),
    ];
  }
  if (!outcome && heading !== -1) {
    return [
      finding(
        file,
        heading + 1,
        "## Outcome section has no frontmatter outcome line",
        "the outcome tool writes both; run `harness outcome record`, or remove the section",
      ),
    ];
  }
  return [];
}

export function checkIdea(
  file: string,
  markdown: string,
  ideas: ReadonlyMap<string, string>,
  metrics: readonly string[],
): Finding[] {
  const parsed = frontmatter(file, markdown);
  if (!parsed) {
    return [
      finding(
        file,
        1,
        "frontmatter is missing",
        `start the file with --- and the idea fields (${IDEA_REQUIRED.join(", ")}) ---`,
      ),
    ];
  }
  const { keys } = parsed;
  const problems = [
    ...parsed.errors,
    ...valueProblems(file, keys),
    ...parentProblems(file, keys, ideas),
    ...harnessProblems(file, keys, metrics),
    ...tierProblems(file, keys, metrics),
    ...outcomeProblems(file, markdown, keys),
  ];
  if (!IDEA_NAME.test(file)) {
    problems.push(
      finding(
        file,
        1,
        "idea file is not named NNNN-slug.md",
        "rename it to a four-digit number and a lowercase slug",
      ),
    );
  }
  problems.sort((a, b) => a.line - b.line);
  for (const key of IDEA_REQUIRED.filter((name) => !keys.has(name))) {
    problems.push(
      finding(file, 1, `frontmatter ${key} is missing`, `add a ${key}: line`),
    );
  }
  return problems;
}

export function ideaNumbers(files: string[]): {
  ideas: Map<string, string>;
  problems: Finding[];
} {
  const ideas = new Map<string, string>();
  const problems: Finding[] = [];
  for (const file of files) {
    const number = IDEA_NAME.exec(file)?.[1];
    if (number === undefined) {
      continue;
    }
    const first = ideas.get(number);
    if (first === undefined) {
      ideas.set(number, file);
    } else {
      problems.push(
        finding(
          file,
          1,
          `idea number ${number} is also used by ${first}`,
          "renumber it to the next free number",
        ),
      );
    }
  }
  return { ideas, problems };
}
