import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../../src/testing/index.js";
import {
  jobText,
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const DIGEST = `sha256:${"a".repeat(64)}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const REF = "ghcr.io/corekraft/kore/api";
const NO_COMMIT = "1".repeat(40);

describe("the app-images workflow is a reusable workflow with no secret and one input", () => {
  it("is triggered by workflow_call alone, so a caller pins it by SHA and nothing else runs it", async () => {
    const body = await text();
    expect(body).toMatch(/^on:\n {2}workflow_call:\n/m);
    expect(body).not.toMatch(
      /^ {2}(push|pull_request|pull_request_target|workflow_dispatch|schedule|workflow_run):/m,
    );
  });

  it("declares no secret and no input but the images folder, the image namespace and the images to build, which name where images.json is, which repository holds each image and which images a run leaves out, and skip no eval", async () => {
    const body = await text();
    expect(body).not.toMatch(/^\s*secrets:/m);
    const inputs = [...body.matchAll(/^ {6}([a-z][\w-]*):$/gm)].map(
      (match) => match[1],
    );
    expect(inputs).toEqual(["images-folder", "image-namespace", "images"]);
  });
});

describe("the app-images workflow pins every action and never skips a failure", () => {
  it("pins each action to a full commit SHA", async () => {
    const uses = [...(await text()).matchAll(/uses:\s*\S+@(\S+)/g)].map(
      (m) => m[1],
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref).toMatch(/^[0-9a-f]{40}\b/);
    }
  });

  it("pins the BuildKit builder image by version and digest, not by its floating default tag", async () => {
    expect(await text()).toMatch(
      /docker buildx create[\s\S]*?--driver-opt image=moby\/buildkit:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}\s/,
    );
  });

  it("has no continue-on-error and no always(), which could run a signature past a failed step", async () => {
    const body = await text();
    expect(body).not.toContain("continue-on-error");
    expect(body).not.toContain("always()");
  });
});

describe("the app-images workflow evaluates before it signs, attests and tags", () => {
  it("runs kore eval on the candidates before any cosign sign, attest or tag step", async () => {
    const body = await text();
    const evalAt = body.indexOf('node "$KORE" eval');
    const signAt = body.indexOf("cosign sign");
    const attestAt = body.indexOf("cosign attest");
    const tagAt = body.indexOf("crane tag ");
    expect(evalAt).toBeGreaterThan(0);
    expect(evalAt).toBeLessThan(signAt);
    expect(signAt).toBeLessThan(attestAt);
    expect(attestAt).toBeLessThan(tagAt);
  });

  it("pushes each image tar file by digest, with no tag", async () => {
    const sign = jobText(await text(), "sign");
    expect(sign).toContain("crane push");
    expect(sign).not.toContain("push-by-digest");
    expect(sign).not.toContain("docker buildx build");
    expect(sign).not.toContain("buildx create");
  });
});

const PUSH_STEP = "Push each image tar file by digest, with no tag";
const NON_JIB_IMAGE = JSON.stringify({ name: "api", carriesPlan: true });

function pushNonJibImage(
  body: string,
  setup: (root: string) => void,
  digest: string,
) {
  return runStep(body, PUSH_STEP, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      IMAGE_NAMESPACE: "corekraft/kore",
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: {
      docker: `if [[ "$2" == "imagetools" ]]; then echo "manifest unknown" >&2; exit 1; fi`,
      mise: `echo "mise $*" >> "$HOME/calls"
if [[ "$3" == crane && "$4" == digest ]]; then echo "${digest}"; fi`,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3" }),
      );
      writeFileSync(join(root, "out", "images.ndjson"), `${NON_JIB_IMAGE}\n`);
      setup(root);
    },
  });
}

describe("the app-images workflow names the fix when a non-Jib tar file is missing or has no digest, and signs nothing", () => {
  it("names the fix when the build-image tar file is missing, and runs no crane", async () => {
    const result = pushNonJibImage(await text(), () => {}, DIGEST);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("api: no non-Jib image tar file");
    expect(result.stderr).toContain("build-image");
    expect(result.stderr).toContain("oci-images");
    expect(existsSync(join(result.root, "calls"))).toBe(false);
  });

  it("names the fix when crane reports no sha256 digest, and pushes nothing", async () => {
    const result = pushNonJibImage(
      await text(),
      (root) => {
        mkdirSync(join(root, "images"));
        writeFileSync(join(root, "images", "api.tar"), "tar");
      },
      "not-a-digest",
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "api: crane did not report a sha256 digest",
    );
    expect(readFileSync(join(result.root, "calls"), "utf8")).not.toContain(
      "crane push",
    );
  });
});

describe("the app-images workflow refuses a step it cannot complete, and signs nothing", () => {
  it("refuses an eval whose push has no base commit, and names the push it needs", async () => {
    const result = runStep(
      await text(),
      "Check that the push has a base commit for the eval",
      {
        env: (root) => ({ APP: join(root, "app"), BASE: NO_COMMIT }),
        setup: (root) => {
          mkdirSync(join(root, "app"));
          spawnSync("git", ["init", "-q", join(root, "app")], {
            env: cleanGitEnv(),
          });
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("github.event.before");
  });

  it("fails closed when an image has other than three attestations, and runs no cosign or mise", async () => {
    const result = runStep(
      await text(),
      "Attest each image with its three predicates",
      {
        env: (root) => ({ OUT: join(root, "out") }),
        stubs: {
          cosign: `echo cosign >> "$(dirname "$0")/../calls"`,
          mise: `echo mise >> "$(dirname "$0")/../calls"`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST })}\n`,
          );
          writeFileSync(
            join(root, "out", "api.eval.json"),
            JSON.stringify({
              attestations: {
                provenance: { predicateType: "x", predicate: {} },
                sbom: { predicateType: "y", predicate: {} },
              },
            }),
          );
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "kore eval's report for api held 2 attestations, not three, so api is not attested (images before it may already be); report it against corekraft/kore, then rerun the workflow",
    );
    expect(result.stderr).not.toContain("nothing is attested");
    expect(existsSync(join(result.root, "calls"))).toBe(false);
  });
});

describe("the app-images workflow says what it could not read from the registry, and signs nothing", () => {
  it("names the image and tag it could not inspect, and the fix, when the registry read fails", async () => {
    const result = runStep(
      await text(),
      "Evaluate each image; a failing eval stops the run before any signature",
      {
        env: (root) => ({
          OUT: join(root, "out"),
          REGISTRY: "ghcr.io",
          SHA,
          BASES: JSON.stringify({ api: NO_COMMIT }),
          APP: join(root, "app"),
          KORE: join(root, "kore.js"),
          PLAINTEXT_SCAN: "false",
          N1_RESULT: "success",
        }),
        stubs: {
          docker: `echo "Error: denied: permission_denied: write_package" >&2; exit 1`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "plan.json"),
            JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
          );
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: true })}\n`,
          );
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${REF}:1.2.3_0123456789ab`);
    expect(result.stderr).toContain("packages: write");
  });
});

describe("the app-images workflow signs nothing when an eval fails", () => {
  it("exits non-zero and names the image when kore eval refuses it, and runs no cosign", async () => {
    const result = runStep(
      await text(),
      "Evaluate each image; a failing eval stops the run before any signature",
      {
        env: (root) => ({
          OUT: join(root, "out"),
          REGISTRY: "ghcr.io",
          SHA,
          BASES: JSON.stringify({ api: NO_COMMIT }),
          APP: join(root, "app"),
          KORE: join(root, "kore.js"),
          PLAINTEXT_SCAN: "false",
          N1_RESULT: "success",
        }),
        stubs: {
          docker: `echo "manifest unknown" >&2; exit 1`,
          mise: `echo mise >> "$(dirname "$0")/../calls"; echo "eval refused api" >&2; exit 1`,
          cosign: `echo cosign >> "$(dirname "$0")/../calls"`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "plan.json"),
            JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
          );
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false })}\n`,
          );
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "api: kore eval failed, so nothing is signed",
    );
    expect(readFileSync(join(result.root, "calls"), "utf8")).toBe("mise\n");
  });
});
