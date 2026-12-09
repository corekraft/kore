const FILE = "evidence.yml";
const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/;

interface Step {
  readonly name: string;
  readonly lines: readonly string[];
}

function stepsOf(text: string): Step[] {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^ {4}steps:\s*$/.test(line));
  if (start === -1) {
    return [];
  }
  const steps: string[][] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^ {6}- /.test(line)) {
      steps.push([line]);
    } else {
      steps.at(-1)?.push(line);
    }
  }
  return steps.map((step) => ({
    name:
      step
        .map((line) => /^\s*(?:- )?name:\s*(.+?)\s*$/.exec(line)?.[1])
        .find((name) => name !== undefined) ??
      step[0]?.trim() ??
      "",
    lines: step,
  }));
}

const mentions = (step: Step, needle: string) =>
  step.lines.some((line) => line.includes(needle));

function runBody(step: Step): string[] {
  const at = step.lines.findIndex((line) => /^\s+(?:- )?run:/.test(line));
  const first = step.lines[at];
  if (first === undefined) {
    return [];
  }
  const inline = first.replace(/^\s+(?:- )?run:\s*/, "");
  return /^[|>]/.test(inline) ? step.lines.slice(at + 1) : [inline];
}

const indexOfRun = (steps: readonly Step[], needle: string) =>
  steps.findIndex((step) =>
    runBody(step).some((line) => line.includes(needle)),
  );

function checkoutProblems(first: Step | undefined): string[] {
  if (first === undefined || !mentions(first, "uses: actions/checkout@")) {
    return [
      `${FILE}: the first step must be actions/checkout, so main is checked out before any code of a pull request runs; put it first`,
    ];
  }
  const keepsToken = !mentions(first, "persist-credentials: false");
  const namesRef = first.lines.some((line) => /^\s+ref:/.test(line));
  return keepsToken || namesRef
    ? [
        `${FILE}: the checkout must set persist-credentials: false and name no ref, so it holds main only and no token; fix it`,
      ]
    : [];
}

function pinProblems(steps: readonly Step[]): string[] {
  return steps.flatMap((step) =>
    step.lines.flatMap((line) => {
      const used = /^\s+(?:- )?uses:\s*(\S+)/.exec(line)?.[1];
      return used === undefined || PINNED.test(used)
        ? []
        : [
            `${FILE}: a step uses ${used}, which is not pinned to a full commit; pin it to the 40-character commit`,
          ];
    }),
  );
}

function orderProblems(steps: readonly Step[]): string[] {
  const fetch = indexOfRun(steps, "refs/pull/");
  const problems: string[] = [];
  const build = indexOfRun(steps, "harness-build");
  if (build === -1 || (fetch !== -1 && build > fetch)) {
    problems.push(
      `${FILE}: the harness must be built from main before the head of the pull request is fetched, so no code of the pull request is in the build; move the build before the fetch`,
    );
  }
  const fork = indexOfRun(steps, "isCrossRepository");
  if (fork === -1 || (fetch !== -1 && fork > fetch)) {
    problems.push(
      `${FILE}: no step reads isCrossRepository before the head of the pull request is fetched, so a head in a fork is not refused; add that step before the fetch`,
    );
  }
  return problems;
}

function expressionProblems(steps: readonly Step[]): string[] {
  return steps
    .filter((step) => runBody(step).some((line) => line.includes("${{")))
    .map(
      (step) =>
        `${FILE}: the step "${step.name}" puts an expression inside run:, which lets an input become shell text; pass it through env: and read the variable`,
    );
}

export function evidenceWorkflowProblems(text: string): string[] {
  const steps = stepsOf(text);
  return [
    ...checkoutProblems(steps[0]),
    ...pinProblems(steps),
    ...orderProblems(steps),
    ...expressionProblems(steps),
  ];
}
