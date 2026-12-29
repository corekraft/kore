import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobIds,
  jobText,
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const KEEP = "Keep only the images that the caller names";
const READ_NON_JIB =
  "Read the non-Jib entries of images.json and check their names and paths";
const READS = /images\.json"|app-images "\$APP"|--app "\$APP"/;
const SERVICE = {
  name: "service",
  context: "app",
  builder: "jib",
  carriesPlan: true,
};
const SANDBOX = {
  name: "sandbox",
  context: "image",
  dockerfile: "image/Dockerfile",
  carriesPlan: false,
};
const LIST = JSON.stringify([SERVICE, SANDBOX]);

function fileOf(run: StepRun, name: string): string {
  return readFileSync(join(run.root, name), "utf8");
}

function keep(wanted: string): Promise<StepRun> {
  return text().then((body) =>
    runStep(jobText(body, "base"), KEEP, {
      env: (root) => ({
        APP: root,
        WANTED: wanted,
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      setup: (root) => {
        writeFileSync(join(root, "images.json"), LIST);
      },
    }),
  );
}

describe("the images input of app-images", () => {
  it("keeps the named images, prints the names left out and gives the list to the other jobs", async () => {
    const run = await keep('["service"]');

    expect(run.status).toBe(0);
    expect(JSON.parse(fileOf(run, "images.json"))).toEqual([SERVICE]);
    expect(JSON.parse(fileOf(run, "images-all.json"))).toEqual([
      SERVICE,
      SANDBOX,
    ]);
    expect(run.stdout).toContain("does not build or push: sandbox");
    expect(fileOf(run, "github-output")).toBe(
      `images=${JSON.stringify([SERVICE])}\n`,
    );
  });

  it.each([
    ["an unknown name", '["service","nope"]', "nope"],
    ["an empty list", "[]", "one or more"],
    ["a name twice", '["service","service"]', "each name once"],
    ["a text that is no list", '"service"', "JSON list"],
    ["a text that is not JSON", "service", "JSON list"],
    ["a list that leaves out the plan", '["sandbox"]', "carriesPlan"],
  ])("refuses %s and builds nothing", async (_, wanted, said) => {
    const run = await keep(wanted);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("nothing is built");
    expect(run.stderr).toContain(said);
    expect(fileOf(run, "images.json")).toBe(LIST);
  });

  it("leaves an image that the caller does not name out of the build", async () => {
    const kept = fileOf(await keep('["service"]'), "images.json");

    const run = runStep(await text(), READ_NON_JIB, {
      env: (root) => ({
        APP: root,
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      setup: (root) => {
        writeFileSync(join(root, "images.json"), kept);
      },
    });

    expect(run.status).toBe(0);
    expect(fileOf(run, "image-entries.ndjson")).toBe("");
  });

  it("is applied in each job that reads the image list, before its first read", async () => {
    const body = await text();
    const readers = jobIds(body).filter((id) => READS.test(jobText(body, id)));

    expect([...readers].sort()).toEqual([
      "base",
      "build-image",
      "build-jib",
      "n1",
      "scan",
      "sign",
    ]);
    for (const id of readers) {
      const job = jobText(body, id);
      expect(job).toContain(`- name: ${KEEP}`);
      expect(job.indexOf(`- name: ${KEEP}`)).toBeLessThan(job.search(READS));
    }
  });
});

describe("the image list of each later job of app-images", () => {
  it("overwrites the image list of each later job with the kept list, so no job builds or pushes a left-out image", async () => {
    const body = await text();
    const base = jobText(body, "base");

    expect(base).toContain("        id: kept\n");
    expect(base).toContain("      images: ${{ steps.kept.outputs.images }}\n");
    for (const id of ["build-image", "build-jib", "n1", "scan", "sign"]) {
      const job = jobText(body, id);
      const run = runStep(job, KEEP, {
        env: (root) => ({ APP: root, KEPT: JSON.stringify([SERVICE]) }),
        setup: (root) => {
          writeFileSync(join(root, "images.json"), LIST);
        },
      });

      expect(job, id).toContain("KEPT: ${{ needs.base.outputs.images }}\n");
      expect(run.status, `${id}: ${run.stderr}`).toBe(0);
      expect(JSON.parse(fileOf(run, "images.json")), id).toEqual([SERVICE]);
      expect(JSON.parse(fileOf(run, "images-all.json")), id).toEqual([
        SERVICE,
        SANDBOX,
      ]);
    }
  });
});
