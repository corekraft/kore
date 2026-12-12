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
const DIGEST_STEP =
  "Digest each image tar file and record it as a candidate, with no push";
const IMAGE = JSON.stringify({
  name: "api",
  carriesPlan: true,
});

function dockerStub(imagetools: string): string {
  return `if [[ "$2" == "imagetools" ]]; then ${imagetools}; fi`;
}

const MISE_CRANE = `echo "mise $*" >> "$(dirname "$0")/../calls"
if [[ "$3" == crane && "$4" == digest ]]; then echo "${DIGEST}"; fi`;

async function runBuild(imagetools: string): Promise<StepRun> {
  return runStep(await text(), DIGEST_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: { docker: dockerStub(imagetools), mise: MISE_CRANE },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      mkdirSync(join(root, "images"));
      writeFileSync(join(root, "images", "api.tar"), "tar");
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
  it("skips an image whose version tag already names its digest, so a rerun neither pushes nor re-signs it", async () => {
    const result = await runBuild(`echo "${DIGEST}"; exit 0`);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(dockerCalls(result.root)).not.toContain("crane push");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toBe("");
  });

  it("does not skip an image whose version tag names another digest, so kore eval refuses it before any signature", async () => {
    const result = await runBuild(`echo "${EARLIER}"; exit 0`);
    expect(result.status).toBe(0);
    expect(dockerCalls(result.root)).not.toContain("crane push");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toContain(`"digest":"${DIGEST}"`);
  });

  it("digests an image whose version tag is not on the registry yet, records it as a candidate, and pushes nothing", async () => {
    const result = await runBuild(`echo "manifest unknown" >&2; exit 1`);
    expect(result.status).toBe(0);
    expect(dockerCalls(result.root)).toContain(
      `mise exec -- crane digest --tarball ${join(result.root, "images", "api.tar")}`,
    );
    expect(dockerCalls(result.root)).not.toContain("crane push");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toContain(`"digest":"${DIGEST}"`);
  });

  it("refuses a registry read that fails for another reason before it pushes anything", async () => {
    const result = await runBuild(
      `echo "denied: permission_denied: write_package" >&2; exit 1`,
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${REF}:1.2.3_0123456789ab`);
    expect(result.stderr).toContain("packages: write");
    expect(dockerCalls(result.root)).not.toContain("crane push");
  });
});
