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

const PUSH_STEP = "Push each image tar file by digest, with no tag";
const EVAL_STEP =
  "Evaluate each image; a failing eval stops the run before any signature";
const PUBLIC_PUSH_STEP =
  "Push each public image tar file by digest, after kore eval passes";
const SIGN_STEP = "Sign each image digest, keylessly";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const DIGEST = `sha256:${"a".repeat(64)}`;
const REF = "ghcr.io/corekraft/kore/api";
const WEB_REF = "ghcr.io/corekraft/kore/web";
const WEB_DIGEST = `sha256:${"b".repeat(64)}`;
const RECORD_MISE = `echo "mise $*" >> "$(dirname "$0")/../calls"
if [[ "$3" == crane && "$4" == digest ]]; then echo "${DIGEST}"; fi`;
const RECORD_DOCKER = `echo "docker $*" >> "$(dirname "$0")/../calls"; echo "manifest unknown" >&2; exit 1`;

function callsOf(result: StepRun): string {
  const file = join(result.root, "calls");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function candidatesOf(result: StepRun): string {
  return readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8");
}

function oldStepRun(body: string, imagesNdjson: string): StepRun {
  return runStep(body, PUSH_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      IMAGE_NAMESPACE: "corekraft/kore",
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: { docker: RECORD_DOCKER, mise: RECORD_MISE },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      mkdirSync(join(root, "images"));
      writeFileSync(join(root, "images", "api.tar"), "tar");
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3" }),
      );
      writeFileSync(join(root, "out", "images.ndjson"), imagesNdjson);
    },
  });
}

function publicPushRun(body: string, candidates: string, tar: string): StepRun {
  return runStep(body, PUBLIC_PUSH_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      GITHUB_WORKSPACE: root,
    }),
    stubs: { mise: RECORD_MISE },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        candidates.replace(/TAR/g, tar),
      );
    },
  });
}

describe("the old push step skips a public image and leaves private images as they were", () => {
  it("records a public image as a candidate with its tar file, and pushes nothing for it", async () => {
    const result = oldStepRun(
      await text(),
      `${JSON.stringify({ name: "api", visibility: "public", carriesPlan: true })}\n`,
    );
    expect(result.status).toBe(0);
    expect(callsOf(result)).not.toContain("crane push");
    expect(candidatesOf(result)).toContain(`"visibility":"public"`);
    expect(candidatesOf(result)).toContain(
      `"tar":"${join(result.root, "images", "api.tar")}"`,
    );
  });

  it("still pushes a private image by digest in the old step, as before", async () => {
    const result = oldStepRun(
      await text(),
      `${JSON.stringify({ name: "api", carriesPlan: true })}\n`,
    );
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `mise exec -- crane push ${join(result.root, "images", "api.tar")} ${REF}@${DIGEST}`,
    );
  });
});

describe("the public push step runs after kore eval and pushes only public candidates", () => {
  it("runs the public push after kore eval and before any signature", async () => {
    const body = await text();
    expect(body.indexOf(EVAL_STEP)).toBeGreaterThan(0);
    expect(body.indexOf(EVAL_STEP)).toBeLessThan(
      body.indexOf(PUBLIC_PUSH_STEP),
    );
    expect(body.indexOf(PUBLIC_PUSH_STEP)).toBeLessThan(
      body.indexOf(SIGN_STEP),
    );
  });

  it("pushes the public candidate by digest and no private candidate", async () => {
    const tar = "/runner/images/api.tar";
    const candidates = [
      `{"name":"api","ref":"${REF}","digest":"${DIGEST}","carriesPlan":true,"tar":"TAR","visibility":"public"}`,
      `{"name":"web","ref":"${WEB_REF}","digest":"${WEB_DIGEST}","carriesPlan":false}`,
    ].join("\n");
    const result = publicPushRun(await text(), `${candidates}\n`, tar);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `mise exec -- crane push ${tar} ${REF}@${DIGEST}`,
    );
    expect(callsOf(result)).not.toContain(WEB_REF);
  });
});
