import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFileSystem } from "../../src/runtime/index.js";
import { removeStepRoots, runStep } from "./app-images-workflow-support.js";
import {
  callerJobIds,
  callerJobText,
} from "./images-caller-workflow-support.js";

afterEach(removeStepRoots);

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const READ = "Read the lanes-images flag from the nonprod overlay";
const OVERLAY = "infra/environments/nonprod/environment.yaml";
const LANES_CALLER = ".github/workflows/lanes-images.yml";
const UNDERCURRENT_CALLER = ".github/workflows/images.yml";
const SIGNERS_THAT_SCAN_THE_IMAGE = [
  "7004ac19c1838f2f3d9bdfc85202f900b8a6c9c5",
  "f74adba696a53b244ebcb99276517051710a8299",
  "47edb19a16c1ffd4be0596585c826df5bdc8f787",
  "94f8283ddb8769ee027a1c56ae20532fae62dd07",
  "808fdaeb29f14b7be94277515a847cb2681371bc",
];

const read = (path: string): Promise<string> =>
  nodeFileSystem.readFile(join(REPO, path));

const callerText = (): Promise<string> => read(LANES_CALLER);

const pinnedIn = (job: string): string | undefined =>
  /app-images\.yml@([0-9a-f]{40})\n/.exec(job)?.[1];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const overlayFeatures = async (): Promise<Record<string, unknown>> => {
  const overlay: unknown = JSON.parse(await read(OVERLAY));
  const features = isRecord(overlay) ? overlay["features"] : undefined;
  if (!isRecord(features)) {
    throw new Error(`${OVERLAY} has no features object`);
  }
  return features;
};

function readFlag(body: string, features: string) {
  const result = runStep(body, READ, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup: (root) => {
      const path = join(root, OVERLAY);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `{ "features": ${features} }\n`);
    },
  });
  const output = () => {
    try {
      return readFileSync(join(result.root, "github-output"), "utf8");
    } catch {
      return "";
    }
  };
  return { ...result, output };
}

describe("the publish of the lanes image is off behind the lanes-images flag", () => {
  it("runs the call only when the read job reports the flag true", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain("    needs: read-flag\n");
    expect(images).toContain(
      "    if: needs.read-flag.outputs.enabled == 'true'\n",
    );
  });

  it("reads false with the flag off, so no run publishes an image", async () => {
    const result = readFlag(await callerText(), `{ "lanes-images": false }`);

    expect(result.status, result.stderr).toBe(0);
    expect(result.output()).toBe("enabled=false\n");
  });

  it("reads true once the flag is turned on, so the call runs", async () => {
    const result = readFlag(await callerText(), `{ "lanes-images": true }`);

    expect(result.status, result.stderr).toBe(0);
    expect(result.output()).toBe("enabled=true\n");
  });

  it("finds the flag declared in the nonprod overlay of the repository, so a push does not fail", async () => {
    const features = await overlayFeatures();

    expect(typeof features["lanes-images"]).toBe("boolean");
  });

  it("refuses an overlay with no boolean for the flag, naming the file and the key, and publishes nothing", async () => {
    const result = readFlag(await callerText(), `{}`);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("lanes-images");
    expect(result.stderr).toContain(OVERLAY);
    expect(result.stderr).toContain("nothing is published");
    expect(result.output()).toBe("");
  });

  it("opens the refusal by naming the caller and the flag it cannot read", async () => {
    const result = readFlag(await callerText(), `{}`);

    expect(result.stderr).toMatch(
      /^lanes-images cannot read lanes-images from /m,
    );
  });

  it("refuses a flag that is a string, not a JSON boolean", async () => {
    const result = readFlag(await callerText(), `{ "lanes-images": "false" }`);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("JSON boolean");
    expect(result.output()).toBe("");
  });

  it("tells the reader to merge the fix into main, because a rerun reads the same commit", async () => {
    const result = readFlag(await callerText(), `{}`);

    expect(result.stderr).toContain("merge that change into main");
    expect(result.stderr).toContain("starts a new run");
    expect(result.stderr).not.toContain("rerun the workflow");
  });

  it("runs on a push to main only", async () => {
    const body = await callerText();

    expect(body).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n/m);
    expect(body).not.toMatch(
      /pull_request|workflow_dispatch|schedule:|workflow_run/,
    );
  });
});

const watched = (body: string): string[] =>
  [...body.matchAll(/^ {6}- "([^"]+)"$/gm)].map((found) => found[1] ?? "");

describe("a change to lanes starts only its own image build", () => {
  it("watches the folder of lanes and no folder of another application", async () => {
    const own = watched(await callerText());
    const other = watched(await read(UNDERCURRENT_CALLER));

    expect(own).toContain("apps/lanes/**");
    expect(own.filter((path) => path.startsWith("apps/undercurrent"))).toEqual(
      [],
    );
    expect(own.filter((path) => path.startsWith("apps/agent-runtime"))).toEqual(
      [],
    );
    expect(other.filter((path) => path.startsWith("apps/lanes"))).toEqual([]);
  });

  it("shares only the nonprod overlay with the undercurrent caller, where each call reads its own flag", async () => {
    const own = watched(await callerText());
    const other = watched(await read(UNDERCURRENT_CALLER));

    expect(own.filter((path) => other.includes(path))).toEqual([OVERLAY]);
  });
});

describe("the images of lanes are signed as the other app images", () => {
  it("calls app-images.yml at the same full commit that the undercurrent caller pins", async () => {
    const lanes = pinnedIn(callerJobText(await callerText(), "images"));
    const undercurrent = pinnedIn(
      callerJobText(await read(UNDERCURRENT_CALLER), "images"),
    );

    expect(lanes).toBeDefined();
    expect(lanes).toBe(undercurrent);
  });

  it("calls a commit that the nonprod image policy trusts", async () => {
    const pinned = pinnedIn(callerJobText(await callerText(), "images"));

    expect(
      await read("infra/environments/nonprod/values/image-policy.yaml"),
    ).toContain(
      `"https://github.com/corekraft/kore/.github/workflows/app-images.yml@${pinned}"`,
    );
  });

  it("calls a signer that is known to scan the image before the push, so the first publish is scanned", async () => {
    const pinned = pinnedIn(callerJobText(await callerText(), "images"));

    expect(SIGNERS_THAT_SCAN_THE_IMAGE).toContain(pinned);
  });

  it("keeps the publish off until the call pins a signer that scans the image", async () => {
    const pinned = pinnedIn(callerJobText(await callerText(), "images"));
    const on = (await overlayFeatures())["lanes-images"] === true;

    expect(pinned).toBeDefined();
    expect(!on || SIGNERS_THAT_SCAN_THE_IMAGE.includes(pinned ?? "")).toBe(
      true,
    );
  });

  it("builds the folder apps/lanes into the namespace corekraft/lanes", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain(
      "    with:\n      images-folder: apps/lanes\n      image-namespace: corekraft/lanes\n",
    );
  });
});

describe("the pin of the lanes images is a commit of the reusable workflow", () => {
  it("pins a full commit, never a branch, a tag or forty zeros", async () => {
    const pinned = pinnedIn(callerJobText(await callerText(), "images"));

    expect(pinned).toMatch(/^[0-9a-f]{40}$/);
    expect(pinned).not.toBe("0".repeat(40));
  });

  it("takes no branch or tag reference and no local path on any uses line", async () => {
    const uses = (await callerText())
      .split("\n")
      .filter((line) => line.trimStart().startsWith("uses:"));

    expect(uses).toContain(
      "    uses: corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc",
    );
    for (const line of uses) {
      expect(line, line).toMatch(/@[0-9a-f]{40}$/);
      expect(line, line).not.toContain("uses: ./");
    }
  });

  it("grants the images job the two signing scopes and read of the contents, and no other scope", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain(
      "    permissions:\n      contents: read\n      id-token: write\n      packages: write\n",
    );
  });

  it("grants no write scope to the job that reads the flag", async () => {
    const readJob = callerJobText(await callerText(), "read-flag");

    expect(readJob).toContain("    permissions:\n      contents: read\n");
    expect(readJob).not.toContain("packages: write");
    expect(readJob).not.toContain("id-token: write");
  });

  it("has exactly two jobs: one that reads the flag, and one that calls app-images.yml", async () => {
    expect(callerJobIds(await callerText())).toEqual(["read-flag", "images"]);
  });

  it("carries no comment, so the file reads as its code alone", async () => {
    expect(await callerText()).not.toMatch(/(^|\s)#/m);
  });
});
