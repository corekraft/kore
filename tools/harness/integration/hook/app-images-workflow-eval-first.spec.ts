import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const DIGEST_STEP =
  "Digest each image tar file and record it as a candidate, with no push";
const EVAL_STEP =
  "Evaluate each image; a failing eval stops the run before any signature";
const PUSH_STEP = "Push each image tar file by digest, with no tag";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const DIGEST = `sha256:${"a".repeat(64)}`;
const REF = "ghcr.io/corekraft/kore/api";
const MISE_RECORD = `echo "mise $*" >> "$(dirname "$0")/../calls"`;

function stepText(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

function pushRun(body: string, tar: string): StepRun {
  return runStep(body, PUSH_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: { mise: MISE_RECORD },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: true, tar })}\n`,
      );
    },
  });
}

function callsOf(result: StepRun): string {
  const file = join(result.root, "calls");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

describe("the app-images workflow pushes no image before kore eval has passed for every image", () => {
  it("digests the images before the eval, and pushes them only after it", async () => {
    const body = await text();
    expect(body.indexOf(DIGEST_STEP)).toBeGreaterThan(0);
    expect(body.indexOf(DIGEST_STEP)).toBeLessThan(body.indexOf(EVAL_STEP));
    expect(body.indexOf(EVAL_STEP)).toBeLessThan(body.indexOf(PUSH_STEP));
  });

  it("runs no crane push in the digest step", async () => {
    expect(stepText(await text(), DIGEST_STEP)).not.toContain("crane push");
  });
});

describe("the push step pushes each candidate by its digest, from the tar file the digest step named", () => {
  it("pushes the candidate's tar file by digest with no tag", async () => {
    const tar = "/runner/images/api.tar";
    const result = pushRun(await text(), tar);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `mise exec -- crane push ${tar} ${REF}@${DIGEST}`,
    );
  });
});
