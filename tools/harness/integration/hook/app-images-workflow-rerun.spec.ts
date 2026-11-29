// The build step of the platform's app-images workflow, run on a rerun where an earlier run may already
// have signed an image. An earlier run applies the version tag only after it has signed every image of the
// commit, so an image whose tag already resolves is skipped: a rebuild would get a new digest, which kore
// eval refuses as a version already published. A registry read that fails for another reason stops the
// step before anything is built. The step runs under bash with a stub docker, as in
// app-images-workflow.spec.ts. Plan: infra/plans/2-implementation.md, ADR 0170, #1565.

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

const DIGEST = `sha256:${"a".repeat(64)}`;
const EARLIER = `sha256:${"b".repeat(64)}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const REF = "ghcr.io/corekraft/kore/api";
const BUILD_STEP = "Build and push each image by digest, with no tag";
const IMAGE = JSON.stringify({
  name: "api",
  context: "api",
  dockerfile: "api/Dockerfile",
  carriesPlan: true,
});

// The docker stub answers `buildx imagetools` with the command given, which must end the stub. Every other
// call is recorded in root/calls, and a build writes DIGEST as its metadata digest.
function dockerStub(imagetools: string): string {
  return `if [[ "$2" == "imagetools" ]]; then ${imagetools}; fi
echo "$*" >> "$(dirname "$0")/../calls"
if [[ "$2" == "build" ]]; then
  while [[ $# -gt 0 ]]; do
    if [[ "$1" == "--metadata-file" ]]; then echo '{"containerimage.digest":"${DIGEST}"}' > "$2"; fi
    shift
  done
fi`;
}

async function runBuild(imagetools: string): Promise<StepRun> {
  return runStep(await text(), BUILD_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      SHA,
    }),
    stubs: { docker: dockerStub(imagetools) },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3" }),
      );
      writeFileSync(join(root, "out", "images.ndjson"), `${IMAGE}\n`);
    },
  });
}

function dockerCalls(root: string): string {
  const path = join(root, "calls");
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

describe("a rerun skips an image an earlier run already tagged", () => {
  it("skips an image whose version tag already resolves, so a rerun neither rebuilds nor re-signs it", async () => {
    const result = await runBuild(`echo "${EARLIER}"; exit 0`);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(dockerCalls(result.root)).not.toContain("buildx build");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toBe("");
  });

  it("builds an image whose version tag is not on the registry yet, and records it as a candidate", async () => {
    const result = await runBuild(`echo "manifest unknown" >&2; exit 1`);
    expect(result.status).toBe(0);
    expect(dockerCalls(result.root)).toContain("buildx build");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toContain(`"digest":"${DIGEST}"`);
  });

  it("refuses a registry read that fails for another reason before it builds anything", async () => {
    const result = await runBuild(
      `echo "denied: permission_denied: write_package" >&2; exit 1`,
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${REF}:1.2.3_0123456789ab`);
    expect(result.stderr).toContain("packages: write");
    expect(dockerCalls(result.root)).not.toContain("buildx build");
  });
});
