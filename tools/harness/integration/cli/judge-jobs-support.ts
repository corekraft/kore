/** A CI job as `gh run view --json jobs` lists it: its name and the steps it ran. */
export interface RunJob {
  name: string;
  steps: { name: string; conclusion: string }[];
}

/**
 * The jobs of a CI run as check.yml splits them (#2643): the kore and harness unit suites carry
 * the coverage steps, each with the conclusion given (success unless named), and static-checks
 * holds its own "Harness tests" step, which is not coverage.
 */
export function runJobs(
  conclusions: { kore?: string; harness?: string } = {},
): RunJob[] {
  return [
    {
      name: "unit-kore",
      steps: [
        {
          name: "Kore and reference app unit tests",
          conclusion: conclusions.kore ?? "success",
        },
      ],
    },
    {
      name: "unit-harness",
      steps: [
        {
          name: "Harness unit tests",
          conclusion: conclusions.harness ?? "success",
        },
      ],
    },
    {
      name: "static-checks",
      steps: [{ name: "Harness tests", conclusion: "success" }],
    },
    { name: "check", steps: [] },
  ];
}
