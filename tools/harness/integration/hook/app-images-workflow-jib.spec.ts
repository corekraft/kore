import { describe, expect, it } from "vitest";
import {
  jobIds,
  jobText,
  permissionsOf,
  text,
} from "./app-images-workflow-support.js";

const PINS: Record<string, string> = {
  "actions/checkout": "3d3c42e5aac5ba805825da76410c181273ba90b1",
  "actions/setup-java": "d1374f8ac74474200d16ef8ecee22c7ae7a51880",
  "actions/upload-artifact": "cf430e030ddbb5b0abf93d22962f4752f3646cd9",
  "actions/download-artifact": "37930b1c2abaa49bbe596cd826c3c89aef350131",
};

describe("no job that holds id-token write runs the app's Gradle wrapper", () => {
  it("runs the Gradle wrapper only in build-jib, and no job holding id-token write runs it", async () => {
    const body = await text();
    const runners = jobIds(body).filter((id) =>
      jobText(body, id).includes("gradlew"),
    );
    expect(runners).toEqual(["build-jib"]);
    const signers = jobIds(body).filter((id) =>
      permissionsOf(jobText(body, id)).includes("id-token: write"),
    );
    expect(signers).toContain("sign");
    for (const id of signers) {
      expect(jobText(body, id)).not.toContain("gradlew");
    }
  });

  it("gives build-jib contents read and no other scope, so it holds no id-token or packages write", async () => {
    expect(permissionsOf(jobText(await text(), "build-jib"))).toEqual([
      "contents: read",
    ]);
  });

  it("gives build-jib no secret, registry login, signature or push", async () => {
    expect(jobText(await text(), "build-jib")).not.toMatch(
      /secrets\.|docker login|cosign|crane|push/,
    );
  });
});

describe("the app-images workflow pins the Jib actions to the table of the issue", () => {
  it("pins every named action to its exact commit SHA wherever it is used", async () => {
    const body = await text();
    for (const match of body.matchAll(/uses: ([\w.-]+\/[\w.-]+)@(\S+)/g)) {
      const [, action, sha] = match;
      if (action !== undefined && sha !== undefined && action in PINS) {
        expect(sha).toBe(PINS[action]);
      }
    }
    for (const [action, sha] of Object.entries(PINS)) {
      expect(body).toContain(`uses: ${action}@${sha}`);
    }
  });
});

describe("build-jib hands its tar files to sign only when it saved one", () => {
  it("uploads jib-images for one day, failing on a missing file, and only when present is true", async () => {
    const job = jobText(await text(), "build-jib");
    expect(job).toContain("name: jib-images");
    expect(job).toContain("path: ${{ runner.temp }}/jib");
    expect(job).toContain("if-no-files-found: error");
    expect(job).toContain("retention-days: 1");
    expect(job).toContain("if: steps.jib.outputs.present == 'true'");
  });

  it("reports present as a job output of build-jib", async () => {
    expect(jobText(await text(), "build-jib")).toContain(
      "present: ${{ steps.jib.outputs.present }}",
    );
  });

  it("makes sign wait for build-jib and build-image, and download jib-images only when present is true", async () => {
    const sign = jobText(await text(), "sign");
    expect(sign).toContain("    needs: [base, n1, build-jib, build-image, scan]\n");
    expect(sign).toContain("if: needs.build-jib.outputs.present == 'true'");
    expect(sign).toContain("name: jib-images");
    expect(sign).toContain("path: ${{ runner.temp }}/jib");
  });

  it("installs crane with the platform's other tools, with no version in the workflow", async () => {
    const body = await text();
    expect(body).toMatch(/^ {10}install_args: node cosign trufflehog crane$/m);
    expect(body).not.toMatch(/crane@|0\.22\.1/);
  });
});
