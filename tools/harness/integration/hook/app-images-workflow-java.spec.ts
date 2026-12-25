import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const URL_PINNED =
  "https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.2%2B10/OpenJDK25U-jdk_x64_linux_hotspot_25.0.2_10.tar.gz";
const SHA_PINNED =
  "987387933b64b9833846dee373b640440d3e1fd48a04804ec01a6dbf718e8ab8";
const SETUP_JAVA =
  "uses: actions/setup-java@d1374f8ac74474200d16ef8ecee22c7ae7a51880";
const BUILD_JIB = {
  job: "build-jib",
  download: "Download the pinned Java release file for the Jib builds",
  setup: "Set up Java for the Jib builds",
};
const N1 = {
  job: "n1",
  download:
    "Download the pinned Java release file for the application's N-1 scripts",
  setup: "Set up Java for the application's N-1 scripts",
};
const JAVA_JOBS = [BUILD_JIB, N1];
const CURL_STUB = `echo "$*" >> "$HOME/curl-args"
out=""
while [[ $# -gt 0 ]]; do
  if [[ "$1" == --output ]]; then out="$2"; fi
  shift
done
cp "$HOME/release-bytes" "$out"`;

function stepBlock(job: string, name: string): string {
  const found = job
    .split("\n      - name: ")
    .find((part) => part.startsWith(`${name}\n`));
  if (found === undefined) {
    throw new Error(`the job has no step named "${name}"`);
  }
  return found;
}

function sha256Of(bytes: string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function runDownload(
  name: string,
  bytes: string,
  sha: string,
  body: string,
): StepRun {
  return runStep(body, name, {
    env: () => ({ JAVA_RELEASE_URL: URL_PINNED, JAVA_RELEASE_SHA256: sha }),
    stubs: { curl: CURL_STUB },
    setup: (root) => writeFileSync(join(root, "release-bytes"), bytes),
  });
}

describe("app-images writes the pinned Java release file's address and sha256 once", () => {
  it("names the address and the sha256 once each, in the top-level env of the workflow", async () => {
    const body = await text();
    expect(body.split(URL_PINNED).length - 1).toBe(1);
    expect(body.split(SHA_PINNED).length - 1).toBe(1);
    expect(body).toContain(
      `\nenv:\n  JAVA_RELEASE_URL: ${URL_PINNED}\n  JAVA_RELEASE_SHA256: ${SHA_PINNED}\n`,
    );
  });

  it("uses no Adoptium API and no temurin distribution in any step", async () => {
    const body = await text();
    expect(body).not.toContain("distribution: temurin");
    expect(body).not.toContain("api.adoptium.net");
  });
});

describe("each job that sets up Java downloads the pinned file first, then sets Java up from it", () => {
  for (const { job, download, setup } of JAVA_JOBS) {
    it(`${job} reads the pinned address and sha256 from the environment in its download step`, async () => {
      const block = stepBlock(jobText(await text(), job), download);
      expect(block).toContain('"$JAVA_RELEASE_URL"');
      expect(block).toContain("$JAVA_RELEASE_SHA256");
    });

    it(`${job} runs its download step before its setup step, and sets Java up from the file at the pinned commit`, async () => {
      const jobBody = jobText(await text(), job);
      expect(jobBody.indexOf(`      - name: ${download}\n`)).toBeLessThan(
        jobBody.indexOf(`      - name: ${setup}\n`),
      );
      const block = stepBlock(jobBody, setup);
      expect(block).toContain(SETUP_JAVA);
      expect(block).toContain("distribution: jdkfile");
      expect(block).toContain("jdk-file: ${{ runner.temp }}/java-jdk.tar.gz");
      expect(block).toContain('java-version: "25.0.2"');
    });
  }

  it("gives the download step of build-jib the same if as its setup step", async () => {
    const jobBody = jobText(await text(), BUILD_JIB.job);
    const condition = "if: steps.entries.outputs.count != '0'";
    expect(stepBlock(jobBody, BUILD_JIB.download)).toContain(condition);
    expect(stepBlock(jobBody, BUILD_JIB.setup)).toContain(condition);
  });
});

describe("the download step checks the file's sha256 before any Java is set up", () => {
  for (const { job, download } of JAVA_JOBS) {
    it(`${job} refuses a file whose bytes differ from the pinned sha256, and names the cause and the fix`, async () => {
      const result = runDownload(
        download,
        "other bytes",
        SHA_PINNED,
        await text(),
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("does not match the pinned sha256");
      expect(result.stderr).toContain("Rerun the workflow");
    });

    it(`${job} passes a file whose sha256 matches, and exits with status zero`, async () => {
      const bytes = "the release bytes";
      const result = runDownload(download, bytes, sha256Of(bytes), await text());
      expect(result.status).toBe(0);
    });

    it(`${job} downloads with curl, failing on an HTTP error, following redirects and retrying`, async () => {
      const bytes = "the release bytes";
      const result = runDownload(download, bytes, sha256Of(bytes), await text());
      const args = readFileSync(join(result.root, "curl-args"), "utf8");
      expect(args).toContain("--fail");
      expect(args).toContain("--location");
      expect(args).toContain("--retry");
      expect(args).toContain(URL_PINNED);
    });

    it(`${job} stops with the address named when curl cannot download the file`, async () => {
      const result = runStep(await text(), download, {
        env: () => ({
          JAVA_RELEASE_URL: URL_PINNED,
          JAVA_RELEASE_SHA256: SHA_PINNED,
        }),
        stubs: { curl: "exit 22" },
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("cannot be downloaded from");
      expect(result.stderr).toContain(URL_PINNED);
    });
  }
});
