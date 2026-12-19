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

  describe("refuses an images-folder it cannot trust, before any build", () => {
    const CHECK = "Check the images-folder input";
    const run = (body: string, folder: string, exists: boolean) =>
      runStep(body, CHECK, {
        env: (root) => ({
          IMAGES_FOLDER: folder,
          APP: join(root, "app", folder),
        }),
        setup: (root) => {
          if (exists) {
            mkdirSync(join(root, "app", folder), { recursive: true });
          }
        },
      });

    it("refuses an absolute folder and names the fix", async () => {
      const body = await text();
      const result = run(body, "/etc", true);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("is an absolute path");
      expect(result.stderr).toContain("apps/undercurrent");
    });

    it("refuses a folder that holds .. and names the fix", async () => {
      const body = await text();
      const result = run(body, "apps/../secrets", true);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('contains ".."');
      expect(result.stderr).toContain("apps/undercurrent");
    });

    it("refuses a folder that is missing from the checkout and names the fix", async () => {
      const body = await text();
      const result = run(body, "apps/missing", false);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("does not exist in the checkout");
      expect(result.stderr).toContain("apps/undercurrent");
    });

    it("accepts a folder that exists under the checkout", async () => {
      const body = await text();
      const result = run(body, "apps/undercurrent", true);

      expect(result.status, result.stderr).toBe(0);
    });

    it("runs the check in every job that reads images.json", async () => {
      const body = await text();

      for (const job of JOBS) {
        const section = jobText(body, job);
        expect(section, `job ${job}`).toContain("- name: Check the images-folder input");
        expect(section, `job ${job}`).toContain(
          "IMAGES_FOLDER: ${{ inputs.images-folder }}",
        );
      }
    });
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
