import { MERGE_JOBS, MERGE_STEP } from "../../src/judge/index.js";

const PASSING_FULL_JOBS = [
  { name: "full", conclusion: "success" },
  ...MERGE_JOBS.map((name) => ({
    name,
    conclusion: "success",
    steps: [{ name: MERGE_STEP, conclusion: "success" }],
  })),
];

export const fullRunView = (url: string, jobs = PASSING_FULL_JOBS): string =>
  JSON.stringify({ status: "completed", url, jobs });
