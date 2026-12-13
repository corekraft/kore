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

const TAG_STEP = "Apply the version tag after signing";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const SIGNED = `sha256:${"a".repeat(64)}`;
const OTHER = `sha256:${"b".repeat(64)}`;
const REF = "ghcr.io/corekraft/kore/api";
const TAG = "1.2.3_0123456789ab";

function tagRun(body: string, tagDigest: string): StepRun {
  return runStep(body, TAG_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: {
      mise: `echo "mise $*" >> "$(dirname "$0")/../calls"
if [[ "$3" == crane && "$4" == digest ]]; then echo "${tagDigest}"; fi`,
      docker: `echo "docker $*" >> "$(dirname "$0")/../calls"; exit 1`,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3" }),
      );
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: SIGNED, carriesPlan: false })}\n`,
      );
    },
  });
}

function callsOf(result: StepRun): string {
  const file = join(result.root, "calls");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

describe("the version tag names the signed digest exactly", () => {
  it("copies the signed manifest to the tag with crane tag, and runs no buildx create", async () => {
    const result = tagRun(await text(), SIGNED);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `mise exec -- crane tag ${REF}@${SIGNED} ${TAG}`,
    );
    expect(callsOf(result)).not.toContain("imagetools create");
  });

  it("fails after tagging when the tag then names another digest, and names the image and both digests", async () => {
    const result = tagRun(await text(), OTHER);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${REF}:${TAG}`);
    expect(result.stderr).toContain(SIGNED);
    expect(result.stderr).toContain(OTHER);
  });
});
