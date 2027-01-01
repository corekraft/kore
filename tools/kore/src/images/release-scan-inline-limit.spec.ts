import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { wholeRunBudgetMs } from "./image-scan-budget.js";

interface Step {
  name?: string;
  run?: string;
  "timeout-minutes"?: number;
}

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
const workflow = parse(
  readFileSync(`${repository}.github/workflows/release.yaml`, "utf8"),
) as { jobs: Record<string, { steps?: Step[] }> };
const releaseSteps = workflow.jobs.release?.steps ?? [];

const inlineScans = [
  {
    stepName: "Build and push the reference image",
    name: "reference",
  },
  {
    stepName: "Build, push, sign and verify the static frontend template image",
    name: "static-frontend",
  },
  {
    stepName: "Build, push, sign and verify the Backstage image",
    name: "backstage",
  },
  {
    stepName: "Build, push, sign and verify the kore-backup image",
    name: "kore-backup",
  },
  {
    stepName: "Build, push, sign and verify the canary-prober image",
    name: "canary-prober",
  },
];

test.each(inlineScans)(
  "ends the inline scan of $name at a 9 minute limit above the whole-run budget, and fails no release on a limit",
  ({ stepName, name }) => {
    const step = releaseSteps.find((candidate) => candidate.name === stepName);
    const scanLine = (step?.run ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.includes(`scan-release-image.sh ${name} `));
    const pattern = new RegExp(
      `^timeout --kill-after=5s 9m bash \\.github/scripts/scan-release-image\\.sh ${name} .+ \\|\\| true$`,
    );
    expect(scanLine ?? "").toMatch(pattern);
    const minutes = /^timeout --kill-after=5s (\d+)m /.exec(
      scanLine ?? "",
    )?.[1];
    expect(Number(minutes) * 60 * 1000).toBeGreaterThan(wholeRunBudgetMs);
    expect(step?.["timeout-minutes"] ?? 0).toBeGreaterThan(9);
  },
);
