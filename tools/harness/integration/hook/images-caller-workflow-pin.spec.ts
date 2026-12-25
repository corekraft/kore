import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  callerJobIds,
  callerJobText,
  callerText,
} from "./images-caller-workflow-support.js";

const PINNED_COMMIT = "47edb19a16c1ffd4be0596585c826df5bdc8f787";
const CALLED = `uses: corekraft/kore/.github/workflows/app-images.yml@${PINNED_COMMIT}`;
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("the caller pins app-images.yml by its full commit, not by a branch", () => {
  it("calls app-images.yml of corekraft/kore at the commit that scans each public image before the push", async () => {
    const body = await callerText();

    expect(body).toContain(`    ${CALLED}\n`);
  });

  it("calls a commit that nonprod trusts and prod does not trust yet", () => {
    const trusts = (environment: string) =>
      readFileSync(
        join(
          repo,
          "infra/environments",
          environment,
          "values/image-policy.yaml",
        ),
        "utf8",
      ).includes(`app-images.yml@${PINNED_COMMIT}"`);

    expect(trusts("nonprod"), "nonprod").toBe(true);
    expect(trusts("prod"), "prod").toBe(false);
  });

  it("takes no branch or tag reference and no local path, on any uses line", async () => {
    const body = await callerText();
    const uses = body
      .split("\n")
      .filter((line) => line.trimStart().startsWith("uses:"));

    expect(uses).toContain(`    ${CALLED}`);
    for (const line of uses) {
      expect(line, line).toMatch(/@[0-9a-f]{40}$/);
      expect(line, line).not.toContain("uses: ./");
    }
  });

  it("sets images-folder to apps/undercurrent and image-namespace to corekraft/undercurrent", async () => {
    const body = await callerText();
    const images = callerJobText(body, "images");

    expect(images).toContain(
      "    with:\n      images-folder: apps/undercurrent\n      image-namespace: corekraft/undercurrent\n",
    );
  });

  it("names no caller in the trust list, because the certificate subject is the called workflow", () => {
    for (const environment of ["nonprod", "prod"]) {
      const values = readFileSync(
        join(
          repo,
          "infra/environments",
          environment,
          "values/image-policy.yaml",
        ),
        "utf8",
      );
      expect(values, environment).not.toContain("workflows/images.yml");
    }
  });
});

describe("the caller runs only on a push to main, and grants its called jobs the scopes they need", () => {
  it("runs on a push to main and on no other event", async () => {
    const body = await callerText();

    expect(body).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n/m);
    expect(body).not.toMatch(/^ {2}(pull_request|workflow_dispatch):/m);
  });

  it("watches the nonprod overlay the flag is read from, and not the vps overlay", async () => {
    const body = await callerText();

    expect(body).toContain(
      '      - "infra/environments/nonprod/environment.yaml"',
    );
    expect(body).not.toContain("infra/environments/vps/environment.yaml");
  });

  it("grants the calling job the scopes app-images.yml needs and no others", async () => {
    const body = await callerText();
    const images = callerJobText(body, "images");

    expect(images).toContain(
      "    permissions:\n      contents: read\n      id-token: write\n      packages: write\n",
    );
  });

  it("grants no write scope to the job that reads the flag", async () => {
    const body = await callerText();
    const read = callerJobText(body, "read-flag");

    expect(read).toContain("    permissions:\n      contents: read\n");
    expect(read).not.toContain("packages: write");
    expect(read).not.toContain("id-token: write");
  });

  it("has exactly two jobs: one that reads the flag, and one that calls app-images.yml", async () => {
    expect(callerJobIds(await callerText())).toEqual(["read-flag", "images"]);
  });
});

describe("the images keep the visibility public line, as main has it", () => {
  const manifest: Array<Record<string, unknown>> = JSON.parse(
    readFileSync(join(repo, "apps/undercurrent/images.json"), "utf8"),
  );

  it("keeps the visibility public line on each image, as main has it", () => {
    expect(manifest.map((image) => image.name)).toEqual(["frontend", "bff"]);
    for (const image of manifest) {
      expect(image, String(image.name)).toHaveProperty("visibility", "public");
    }
  });
});
