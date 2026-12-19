import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const LIST = "List the images of images.json and check their names";
const FOLDER = "apps/undercurrent";
const JOBS = ["build-jib", "build-image", "base", "n1", "sign"];
const APP_ENV =
  "APP: ${{ github.workspace }}/app/${{ inputs.images-folder }}";

describe("app-images reads images.json from the folder the caller names", () => {
  it("declares an optional images-folder input whose default is the root", async () => {
    const body = await text();

    expect(body).toMatch(
      /on:\n {2}workflow_call:\n {4}inputs:\n {6}images-folder:\n {8}description: ".+"\n {8}type: string\n {8}required: false\n {8}default: "\."\n/,
    );
  });

  it("points every job that reads images.json at the folder the input names", async () => {
    const body = await text();

    for (const job of JOBS) {
      expect(jobText(body, job), `job ${job}`).toContain(APP_ENV);
    }
  });

  it("builds each image from the folder the caller names, so its context resolves there", async () => {
    const body = await text();

    for (const job of ["build-jib", "build-image"]) {
      expect(jobText(body, job), `job ${job}`).toContain(
        "working-directory: app/${{ inputs.images-folder }}",
      );
    }
  });

  it("lists the images of an images.json in the folder the caller names", async () => {
    const body = await text();
    const result = runStep(body, LIST, {
      env: (root) => ({
        APP: join(root, "app", FOLDER),
        REGISTRY: "ghcr.io",
        REPO: "corekraft/kore",
      }),
      setup: (root) => {
        const path = join(root, "app", FOLDER, "images.json");
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, JSON.stringify([{ name: "frontend" }]));
      },
    });

    expect(result.status, result.stderr).toBe(0);
    const candidates = readFileSync(
      join(result.root, "app-images", "candidates.ndjson"),
      "utf8",
    );
    expect(candidates).toContain('"ref":"ghcr.io/corekraft/kore/frontend"');
  });

  it("refuses a folder with no images.json and names the file it could not read", async () => {
    const body = await text();
    const result = runStep(body, LIST, {
      env: (root) => ({
        APP: join(root, "app", FOLDER),
        REGISTRY: "ghcr.io",
        REPO: "corekraft/kore",
      }),
      setup: (root) => {
        mkdirSync(join(root, "app", FOLDER), { recursive: true });
      },
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("cannot read images.json");
    expect(result.stderr).toContain("in the images folder of the application");
    expect(result.stderr).not.toContain("at the root of the application");
  });
});
