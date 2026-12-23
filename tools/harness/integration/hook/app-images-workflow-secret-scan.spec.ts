import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  permissionsOf,
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const SCRIPT = "tools/image-secret-scan/public_images.py";
const CHECK = "Refuse a public image file that the scan job did not pass";
const PUBLIC = `{"name":"web","visibility":"public"}`;
const PRIVATE = `{"name":"kept","builder":"jib"}`;
const DIGEST = createHash("sha256").update("scanned bytes").digest("hex");

function checkScanned(
  scanned: string,
  result = "success",
  bytes = "scanned bytes",
): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, CHECK, {
      env: (root) => ({ OUT: root, SCANNED: scanned, SCAN_RESULT: result }),
      setup: (root) => {
        mkdirSync(join(root, "images"));
        writeFileSync(join(root, "images", "web.tar"), bytes);
        writeFileSync(join(root, "images.ndjson"), `${PUBLIC}\n${PRIVATE}\n`);
      },
    }),
  );
}

function refusePrivate(
  step: string,
  entry: string,
  privateRepository: string,
): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, step, {
      env: (root) => ({
        APP: root,
        PRIVATE_REPOSITORY: privateRepository,
      }),
      setup: (root) => {
        writeFileSync(join(root, "images.json"), `[${entry}]`);
      },
    }),
  );
}

describe("the scan job reads the public images with no right but contents read", () => {
  it("holds contents read and no other scope, no secret and no registry command", async () => {
    const job = jobText(await text(), "scan");
    expect(permissionsOf(job)).toEqual(["contents: read"]);
    expect(job).not.toMatch(
      /secrets\.|docker login|cosign|crane|id-token|packages/,
    );
  });

  it("waits for both builds and runs the scan of the platform commit that the caller pinned", async () => {
    const job = jobText(await text(), "scan");
    expect(job).toContain("    needs: [base, build-jib, build-image]\n");
    expect(job).toContain("ref: ${{ needs.base.outputs.platform }}");
    expect(job).toContain(SCRIPT);
    expect(job).toContain("digests: ${{ steps.scan.outputs.digests }}");
  });

  it.each(["build-jib", "build-image"])(
    "%s scans its image files after the build and before the upload of the artifact",
    async (id) => {
      const job = jobText(await text(), id);
      const build = job.indexOf("saved=$((saved + 1))");
      const checkout = job.indexOf("path: platform");
      const scan = job.indexOf(SCRIPT);
      const upload = job.indexOf("actions/upload-artifact");
      expect(build).toBeGreaterThan(0);
      expect(checkout).toBeGreaterThan(build);
      expect(scan).toBeGreaterThan(checkout);
      expect(upload).toBeGreaterThan(scan);
    },
  );

  it("never writes draft entries, which are for a person's computer", async () => {
    expect(await text()).not.toContain("--draft");
  });

  it.each(["build-jib", "build-image", "scan"])(
    "%s lasts twice as long as the scanner's own time limit, so a hung scanner says why it stopped",
    async (id) => {
      const scanner = readFileSync(
        join(import.meta.dirname, "..", "..", "..", "image-secret-scan", "scan.py"),
        "utf8",
      );
      const seconds = Number(/timeout=(\d+)\)/.exec(scanner)?.[1]);
      const minutes = Number(
        /timeout-minutes: (\d+)/.exec(jobText(await text(), id))?.[1],
      );
      expect(seconds).toBeGreaterThan(0);
      expect(seconds * 2).toBeLessThanOrEqual(minutes * 60);
    },
  );

  it("runs no scan in sign", async () => {
    expect(jobText(await text(), "sign")).not.toContain(SCRIPT);
  });

  it("takes no input that turns the scan off", async () => {
    const body = await text();
    const inputs = body.slice(
      body.indexOf("    inputs:\n"),
      body.indexOf("permissions: {}"),
    );
    expect(inputs.match(/^ {6}[a-z-]+(?=:)/gm)).toEqual([
      "      images-folder",
      "      image-namespace",
      "      images",
    ]);
    expect(jobText(body, "scan")).not.toMatch(/^ {4}if:/m);
  });
});

describe("sign pushes a public image file only when the scan job passed that file", () => {
  it("runs the check before the first push", async () => {
    const sign = jobText(await text(), "sign");
    expect(sign).toContain("SCAN_RESULT: ${{ needs.scan.result }}");
    expect(sign).toContain("SCANNED: ${{ needs.scan.outputs.digests }}");
    expect(sign.indexOf(CHECK)).toBeGreaterThan(0);
    expect(sign.indexOf(CHECK)).toBeLessThan(
      sign.indexOf("Push each image tar file by digest, with no tag"),
    );
  });

  it("passes a file with the sha256 that the scan gave, and asks none of a private image", async () => {
    const run = await checkScanned(`web ${DIGEST}`);
    expect(run.status).toBe(0);
  });

  it.each([
    ["another file", `web ${DIGEST}`, "success", "other bytes"],
    ["no output of the scan", "", "success", "scanned bytes"],
    ["the sha256 of another name", `kept ${DIGEST}`, "success", "scanned bytes"],
    ["a skipped scan job", `web ${DIGEST}`, "skipped", "scanned bytes"],
    ["a cancelled scan job", `web ${DIGEST}`, "cancelled", "scanned bytes"],
  ])("refuses %s", async (_, scanned, result, bytes) => {
    const run = await checkScanned(scanned, result, bytes);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("nothing is pushed");
  });
});

describe.each([
  [
    "Refuse a non-public Jib image in a public repository",
    `"builder":"jib",`,
  ],
  ["Refuse a non-public image in a public repository", ""],
])("%s", (step, builder) => {
  const kept = `{"name":"kept",${builder}"visibility":"private"}`;
  const unnamed = `{${builder}"name":"kept"}`;
  const open = `{"name":"web",${builder}"visibility":"public"}`;

  it.each([kept, unnamed])("refuses %s before the build", async (entry) => {
    const run = await refusePrivate(step, entry, "false");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("the image kept does not declare");
  });

  it("builds a public image of a public repository", async () => {
    expect((await refusePrivate(step, open, "false")).status).toBe(0);
  });

  it("builds any image of a private repository", async () => {
    expect((await refusePrivate(step, kept, "true")).status).toBe(0);
  });
});
