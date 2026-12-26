import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFileSystem } from "../../src/runtime/index.js";
import { removeStepRoots, runStep } from "./app-images-workflow-support.js";
import { callerJobText } from "./images-caller-workflow-support.js";

afterEach(removeStepRoots);

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const READ = "Read the agent-runtime-images flag from the nonprod overlay";
const OVERLAY = "infra/environments/nonprod/environment.yaml";
const NEW_COMMIT = "0000000000000000000000000000000000000000";
const SIGNERS_THAT_SIGN_IN_THE_LEGACY_FORM = [
  "f74adba696a53b244ebcb99276517051710a8299",
  "47edb19a16c1ffd4be0596585c826df5bdc8f787",
  NEW_COMMIT,
];
const SIGNERS_THAT_SCAN_THE_IMAGE = [
  "7004ac19c1838f2f3d9bdfc85202f900b8a6c9c5",
  ...SIGNERS_THAT_SIGN_IN_THE_LEGACY_FORM,
];

const read = (path: string): Promise<string> =>
  nodeFileSystem.readFile(join(REPO, path));

const callerText = (): Promise<string> =>
  read(".github/workflows/agent-runtime-images.yml");

function readFlag(body: string, features: string) {
  const result = runStep(body, READ, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup: (root) => {
      const path = join(root, OVERLAY);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `{ "features": ${features} }\n`);
    },
  });
  const output = () =>
    readFileSync(join(result.root, "github-output"), "utf8");
  return { ...result, output };
}

describe("the publish of the agent-runtime images is off behind a flag", () => {
  it("runs the call only when the read job reports the flag true", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain("    needs: read-flag\n");
    expect(images).toContain(
      "    if: needs.read-flag.outputs.enabled == 'true'\n",
    );
  });

  it("reads false with the flag off, so no run publishes an image", async () => {
    const result = readFlag(
      await callerText(),
      `{ "agent-runtime-images": false }`,
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.output()).toBe("enabled=false\n");
  });

  it("finds the flag declared in the nonprod overlay of the repository, so a push does not fail", async () => {
    const overlay = JSON.parse(await read(OVERLAY)) as {
      features: Record<string, unknown>;
    };

    expect(typeof overlay.features["agent-runtime-images"]).toBe("boolean");
  });

  it("refuses an overlay with no boolean for the flag and publishes nothing", async () => {
    const result = readFlag(await callerText(), `{}`);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("agent-runtime-images");
    expect(result.stderr).toContain(OVERLAY);
    expect(result.stderr).toContain("nothing is published");
  });

  it("tells the reader to merge the fix into main, because a rerun reads the same commit", async () => {
    const result = readFlag(await callerText(), `{}`);

    expect(result.stderr).toContain("merge that change into main");
    expect(result.stderr).toContain("starts a new run");
    expect(result.stderr).not.toContain("rerun the workflow");
  });

  it("runs on a push to main only", async () => {
    const body = await callerText();

    expect(body).toContain("on:\n  push:\n    branches: [main]\n");
    expect(body).not.toMatch(/pull_request|workflow_dispatch|schedule:/);
  });
});

const watched = (body: string): string[] =>
  [...body.matchAll(/^ {6}- "([^"]+)"$/gm)].map((found) => found[1] ?? "");

describe("a change to one application starts only its own image build", () => {
  it("watches the folder of agent-runtime and no folder of the other application", async () => {
    const own = watched(await callerText());
    const other = watched(await read(".github/workflows/images.yml"));

    expect(own).toContain("apps/agent-runtime/**");
    expect(own.filter((path) => path.startsWith("apps/undercurrent"))).toEqual([]);
    expect(other).toContain("apps/undercurrent/**");
    expect(other.filter((path) => path.startsWith("apps/agent-runtime"))).toEqual([]);
  });

  it("shares only the nonprod overlay with it, where each call reads its own flag", async () => {
    const own = watched(await callerText());
    const other = watched(await read(".github/workflows/images.yml"));

    expect(own.filter((path) => other.includes(path))).toEqual([OVERLAY]);
  });
});

describe("the images of agent-runtime are signed as each other app image", () => {
  it("calls the signer that loads Java from the release file checked by sha256", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain(
      `    uses: corekraft/kore/.github/workflows/app-images.yml@${NEW_COMMIT}\n`,
    );
  });

  it("calls the images workflow at a commit that the policy of the cluster trusts", async () => {
    const images = callerJobText(await callerText(), "images");
    const called =
      /uses: corekraft\/kore\/(\.github\/workflows\/app-images\.yml@[0-9a-f]{40})\n/.exec(
        images,
      )?.[1];

    expect(called).toBeDefined();
    expect(await read("infra/environments/nonprod/values/image-policy.yaml")).toContain(
      `"https://github.com/corekraft/kore/${called}"`,
    );
    expect(images).toContain("images-folder: apps/agent-runtime\n");
  });

  it("names the public package after the application, because a public package cannot become private again", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain(
      "      image-namespace: corekraft/agent-runtime\n",
    );
  });

  it("calls a signer that is known to scan the image, so the flag publishes no image unscanned", async () => {
    const images = callerJobText(await callerText(), "images");
    const pinned = /app-images\.yml@([0-9a-f]{40})\n/.exec(images)?.[1];

    expect(SIGNERS_THAT_SCAN_THE_IMAGE).toContain(pinned);
  });

  it("calls a signer that also signs in the form that Policy Controller reads", async () => {
    const images = callerJobText(await callerText(), "images");
    const pinned = /app-images\.yml@([0-9a-f]{40})\n/.exec(images)?.[1];

    expect(SIGNERS_THAT_SIGN_IN_THE_LEGACY_FORM).toContain(pinned);
  });

  it("keeps the publish off until the call pins a signer that is known to scan the image", async () => {
    const images = callerJobText(await callerText(), "images");
    const pinned = /app-images\.yml@([0-9a-f]{40})\n/.exec(images)?.[1];
    const overlay = JSON.parse(await read(OVERLAY)) as {
      features: Record<string, unknown>;
    };

    const on = overlay.features["agent-runtime-images"] === true;

    expect(pinned).toBeDefined();
    expect(!on || SIGNERS_THAT_SCAN_THE_IMAGE.includes(pinned ?? "")).toBe(true);
  });

  it("publishes the service image and the sandbox image from the Dockerfile that refuses Claude Code, and no other image", async () => {
    const images = JSON.parse(
      await read("apps/agent-runtime/images.json"),
    ) as { name: string; context?: string; dockerfile?: string }[];

    expect(images.map((image) => image.name)).toEqual([
      "service",
      "agent-sandbox",
    ]);
    expect(images).toContainEqual({
      name: "agent-sandbox",
      context: "image",
      dockerfile: "image/Dockerfile",
      carriesPlan: false,
      visibility: "public",
    });
  });
});

describe("the pin of the agent-runtime images is a real commit, not a placeholder", () => {
  it("refuses the placeholder of forty zeros, which the merge commit of the correction replaces", async () => {
    const images = callerJobText(await callerText(), "images");
    const pinned = /app-images\.yml@([0-9a-f]{40})\n/.exec(images)?.[1];

    expect(pinned).not.toBe("0".repeat(40));
  });
});
