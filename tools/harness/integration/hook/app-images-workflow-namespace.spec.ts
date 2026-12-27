import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const LIST = "List the images of images.json and check their names";
const CHECK = "Check the image-namespace input";
const VISIBILITY = "Check each image name's visibility before any registry write";
const JOBS = ["build-jib", "build-image", "base", "n1", "sign"];
const FIX = "corekraft/example-app";
const NAMESPACE_ENV = "IMAGE_NAMESPACE: ${{ inputs.image-namespace }}";
const JOB_NAMESPACE_ENV =
  "IMAGE_NAMESPACE: ${{ inputs.image-namespace || github.repository }}";

describe("app-images takes an image-namespace input whose default keeps every caller unchanged", () => {
  it("declares an optional image-namespace input whose default is empty", async () => {
    const body = await text();

    expect(body).toMatch(
      /\n {6}image-namespace:\n {8}description: ".+"\n {8}type: string\n {8}required: false\n {8}default: ""\n/,
    );
  });

  it("names each image by the namespace, and by the repository when the input is empty", async () => {
    const body = await text();

    for (const job of ["base", "sign"]) {
      expect(jobText(body, job), `job ${job}`).toContain(JOB_NAMESPACE_ENV);
    }
  });

  it("builds the ref of each image from the namespace in the base job", async () => {
    const body = await text();
    const result = runStep(body, LIST, {
      env: (root) => ({
        APP: join(root, "app"),
        REGISTRY: "ghcr.io",
        REPO: "corekraft/kore",
        IMAGE_NAMESPACE: "corekraft/example-app",
      }),
      setup: (root) => {
        mkdirSync(join(root, "app"), { recursive: true });
        writeFileSync(
          join(root, "app", "images.json"),
          JSON.stringify([{ name: "frontend" }]),
        );
      },
    });

    expect(result.status, result.stderr).toBe(0);
    const candidates = readFileSync(
      join(result.root, "app-images", "candidates.ndjson"),
      "utf8",
    );
    expect(candidates).toContain('"ref":"ghcr.io/corekraft/example-app/frontend"');
  });

  it("builds the ref of each image from the repository when the namespace is the repository", async () => {
    const body = await text();
    const result = runStep(body, LIST, {
      env: (root) => ({
        APP: join(root, "app"),
        REGISTRY: "ghcr.io",
        REPO: "corekraft/kore",
        IMAGE_NAMESPACE: "corekraft/kore",
      }),
      setup: (root) => {
        mkdirSync(join(root, "app"), { recursive: true });
        writeFileSync(
          join(root, "app", "images.json"),
          JSON.stringify([{ name: "frontend" }]),
        );
      },
    });

    expect(result.status, result.stderr).toBe(0);
    const candidates = readFileSync(
      join(result.root, "app-images", "candidates.ndjson"),
      "utf8",
    );
    expect(candidates).toContain('"ref":"ghcr.io/corekraft/kore/frontend"');
  });
});

describe("app-images checks the visibility of the namespace's packages, not the caller's", () => {
  it("probes the ref of the namespace when the caller's repository differs", async () => {
    const body = await text();
    const result = runStep(body, VISIBILITY, {
      env: (root) => ({
        OUT: join(root, "out"),
        GITHUB_REPOSITORY: "corekraft/kore",
        GITHUB_TOKEN: "stub-value",
        ACTOR: "stub-actor",
        REPO: "corekraft/kore",
        IMAGE_NAMESPACE: "corekraft/example-app",
        PLAINTEXT_SCAN: "true",
      }),
      setup: (root) => {
        mkdirSync(join(root, "out"), { recursive: true });
        writeFileSync(
          join(root, "out", "images.ndjson"),
          JSON.stringify({ name: "frontend", visibility: "private" }) + "\n",
        );
      },
      stubs: { gh: "echo false", curl: "exit 22" },
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("corekraft/example-app/frontend");
    expect(result.stderr).not.toContain("corekraft/kore/frontend");
  });
});

describe("app-images refuses an image-namespace it cannot trust, before any build", () => {
  const run = (namespace: string) =>
    text().then((body) =>
      runStep(body, CHECK, {
        env: () => ({ IMAGE_NAMESPACE: namespace }),
      }),
    );

  it("passes an empty namespace, which is the default and keeps every caller unchanged", async () => {
    const result = await run("");

    expect(result.status, result.stderr).toBe(0);
  });

  it("accepts one organisation and one repository in lower case", async () => {
    const result = await run(FIX);

    expect(result.status, result.stderr).toBe(0);
  });

  it.each([
    ["an upper case name", "corekraft/Example-App"],
    ["a second slash", "corekraft/example/app"],
    ["two dots", "corekraft/example..app"],
    ["another organisation", "other/example-app"],
    ["an empty segment", "corekraft/"],
  ])("refuses %s and names the fix", async (_case, namespace) => {
    const result = await run(namespace);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`image-namespace "${namespace}"`);
    expect(result.stderr).toContain(FIX);
    expect(result.stderr).toContain("nothing is built");
  });

  it("names no folder of the old repository in its refusal", async () => {
    const result = await run("other/example-app");

    expect(result.status).not.toBe(0);
    expect(result.stderr).not.toContain("undercurrent");
  });

  it("runs the check in every job that reads images.json", async () => {
    const body = await text();

    for (const job of JOBS) {
      const section = jobText(body, job);
      expect(section, `job ${job}`).toContain(`- name: ${CHECK}`);
      expect(section, `job ${job}`).toContain(NAMESPACE_ENV);
    }
  });

  it("hands the value to the check through an env variable and never in a run script", async () => {
    const body = await text();
    const lines = body
      .split("\n")
      .filter((line) => line.includes("inputs.image-namespace"));

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.trim()).toMatch(/^IMAGE_NAMESPACE: \$\{\{ inputs\.image-namespace/);
    }
  });
});
