import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const body = readFileSync(
  join(repo, ".github/workflows/undercurrent-outside-check.yml"),
  "utf8",
);

const FLAG_STEP = "Read the Undercurrent outside check flag";
const REPO = "corekraft/kore";
const FLAG = "undercurrent.outside-check";

const flagGh = (content: string | null): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1" in
  api) ${content === null ? "exit 1" : `printf '%s' '${content}'`} ;;
  *) exit 0 ;;
esac`;

function flagStep(content: string | null): StepRun {
  return runStep(body, FLAG_STEP, {
    env: (root) => ({
      GH_TOKEN: "test-token",
      GH_REPO: REPO,
      GITHUB_OUTPUT: join(root, "output"),
    }),
    stubs: { gh: flagGh(content) },
  });
}

function outputOf(result: StepRun): string {
  return readFileSync(join(result.root, "output"), "utf8");
}

describe("the Undercurrent outside check does nothing while its flag is off, and ends green", () => {
  it("reads the flag from the nonprod flag file on the default branch, with no checkout", () => {
    expect(body).toMatch(
      /repos\/\$GH_REPO\/contents\/infra\/environments\/nonprod\/flags\/undercurrent\.json/,
    );
    expect(body).not.toMatch(/actions\/checkout/);
  });

  it("reads the flag as off when the file does not set it, and ends green", () => {
    const result = flagStep(
      Buffer.from(JSON.stringify({ flags: {} })).toString("base64"),
    );

    expect(result.status).toBe(0);
    expect(outputOf(result)).toMatch(/^on=false$/m);
  });

  it("reads the flag as on when the file sets it true", () => {
    const flags = { [FLAG]: true };
    const result = flagStep(
      Buffer.from(JSON.stringify({ flags })).toString("base64"),
    );

    expect(outputOf(result)).toMatch(/^on=true$/m);
  });

  it("stops when it cannot read the flag file, since the flag state is then unknown", () => {
    const result = flagStep(null);

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(
      /could not read infra\/environments\/nonprod/,
    );
  });

  it("holds the probe, the log step and the failure step behind the flag", () => {
    expect(body).toMatch(/^ {8}if: steps\.flag\.outputs\.on == 'true'$/m);
    expect(body).toMatch(
      /if: always\(\) && steps\.flag\.outputs\.on == 'true' && steps\.probe\.outputs\.line != ''/,
    );
    expect(body).toMatch(
      /if: always\(\) && steps\.flag\.outputs\.on == 'true' && steps\.probe\.outputs\.result == 'down'/,
    );
  });

  it("declares the flag off by default, feature-flagged, with a rollout", () => {
    const manifest = JSON.parse(
      readFileSync(join(repo, "apps/undercurrent/flags.yaml"), "utf8"),
    ) as { flags: Array<Record<string, unknown>> };
    const entry = manifest.flags.find((flag) => flag.name === FLAG);

    expect(entry).toMatchObject({
      default: false,
      safetyPattern: "feature-flagged",
      rollout: { kind: "flag" },
    });
  });
});
