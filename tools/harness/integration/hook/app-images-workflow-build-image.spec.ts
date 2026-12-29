import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobIds,
  jobText,
  permissionsOf,
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const CHECK =
  "Read the non-Jib entries of images.json and check their names and paths";
const BUILD = "Build each image and save it as an OCI tar file";
const RECORD_DOCKER = `echo "docker $*" >> "$HOME/calls"`;
const BUILD_FAILS = `${RECORD_DOCKER}
if [[ "$2" == build ]]; then exit 1; fi`;
const DOCKERFILE_IMAGE = `{"name":"api","context":"api","dockerfile":"api/Dockerfile"}`;
const DOTTED_IMAGE = `{"name":"web.api-v2","context":"web","dockerfile":"web/Dockerfile"}`;
const JIB_IMAGE = `{"name":"bff","context":"bff","builder":"jib"}`;

function callsOf(result: StepRun): string {
  const file = join(result.root, "calls");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function outputOf(result: StepRun): string {
  const file = join(result.root, "github-output");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function checkImages(imagesJson: string): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, CHECK, {
      env: (root) => ({
        APP: join(root, "app"),
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      setup: (root) => {
        mkdirSync(join(root, "app"));
        writeFileSync(join(root, "app", "images.json"), imagesJson);
      },
    }),
  );
}

function buildImages(entries: string, docker: string): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, BUILD, {
      env: (root) => ({
        APP: join(root, "app"),
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      stubs: { docker },
      cwd: (root) => join(root, "app"),
      setup: (root) => {
        mkdirSync(join(root, "app"));
        writeFileSync(join(root, "image-entries.ndjson"), entries);
      },
    }),
  );
}

describe("build-image holds contents read and no signing scope", () => {
  it("gives build-image contents read and no other scope, so it holds no id-token or packages write", async () => {
    expect(permissionsOf(jobText(await text(), "build-image"))).toEqual([
      "contents: read",
    ]);
  });

  it("gives build-image no secret, registry login, signature, push or OIDC token", async () => {
    expect(jobText(await text(), "build-image")).not.toMatch(
      /secrets\.|docker login|cosign|crane|push|id-token|packages/,
    );
  });

  it("checks the application out at the caller's commit without leaving credentials, and the platform only after the build", async () => {
    const job = jobText(await text(), "build-image");
    expect(job).toContain(
      "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    );
    expect(job).toContain("path: app");
    expect(job).toContain("persist-credentials: false");
    expect(job.indexOf("path: platform")).toBeGreaterThan(
      job.indexOf("saved=$((saved + 1))"),
    );
  });
});

describe("build-image runs on its own, so a failed build fails the caller run", () => {
  it("makes scan and sign wait for build-jib and build-image, and no other job waits on build-image", async () => {
    const body = await text();
    expect(jobText(body, "sign")).toContain(
      "    needs: [base, n1, build-jib, build-image, scan]\n",
    );
    for (const id of jobIds(body).filter((job) => !["scan", "sign"].includes(job))) {
      expect(jobText(body, id)).not.toMatch(/needs:.*build-image/);
    }
    expect(jobText(body, "build-image")).not.toContain("continue-on-error");
  });

  it("downloads oci-images in sign only when present is true", async () => {
    const sign = jobText(await text(), "sign");
    expect(sign).toContain("if: needs.build-image.outputs.present == 'true'");
    expect(sign).toContain("name: oci-images");
    expect(sign).toContain("path: ${{ runner.temp }}/images");
  });
});

describe("build-image refuses a non-Jib image name it cannot build, and names the fix", () => {
  it("refuses an image name with an upper-case letter, names it, and sets no count", async () => {
    const result = await checkImages(
      JSON.stringify([
        { name: "Bad_Name", context: "api", dockerfile: "api/Dockerfile" },
      ]),
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Bad_Name");
    expect(result.stderr).toContain("Rename it");
    expect(outputOf(result)).not.toContain("count=");
  });

  it("accepts a dotted, dashed name that the Jib rule would refuse, and counts it", async () => {
    const result = await checkImages(`[${DOTTED_IMAGE}]`);
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=1");
  });
});

describe("build-image refuses a context or dockerfile path that leaves the application, and names the image", () => {
  it.each([
    [
      "a context with ..",
      { context: "api/../../secret", dockerfile: "api/Dockerfile" },
    ],
    [
      "a dockerfile with ..",
      { context: "api", dockerfile: "../api/Dockerfile" },
    ],
    ["an absolute context", { context: "/etc", dockerfile: "api/Dockerfile" }],
    [
      "an absolute dockerfile",
      { context: "api", dockerfile: "/etc/Dockerfile" },
    ],
    ["a Dockerfile image with no dockerfile", { context: "api" }],
  ])(
    "refuses %s, names the image, and sets no count",
    async (_form, fields) => {
      const result = await checkImages(
        JSON.stringify([{ name: "api", ...fields }]),
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("api");
      expect(outputOf(result)).not.toContain("count=");
    },
  );
});

describe("build-image checks only the non-Jib entries of images.json", () => {
  it("leaves a Jib entry out of its check, even one with a name it would refuse", async () => {
    const result = await checkImages(
      JSON.stringify([{ name: "Bad_Name", context: "bff", builder: "jib" }]),
    );
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=0");
    expect(
      readFileSync(join(result.root, "image-entries.ndjson"), "utf8"),
    ).toBe("");
  });

  it("writes only the non-Jib entries for the build, leaving the Jib entry out", async () => {
    const result = await checkImages(`[${DOCKERFILE_IMAGE},${JIB_IMAGE}]`);
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=1");
    const entries = readFileSync(
      join(result.root, "image-entries.ndjson"),
      "utf8",
    ).trimEnd();
    expect(entries.split("\n")).toHaveLength(1);
    expect(entries).toContain('"name":"api"');
    expect(entries).not.toContain("bff");
  });

  it("refuses images.json that is not a JSON list, and names the fix", async () => {
    const result = await checkImages("{not a list");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("images.json");
    expect(result.stderr).toContain("JSON list");
  });
});

describe("build-image builds each non-Jib image to a docker-format tar file, with no push and no metadata file", () => {
  it("builds each non-Jib image with type=docker into the images folder, from the application folder", async () => {
    const result = await buildImages(
      `${DOCKERFILE_IMAGE}\n${DOTTED_IMAGE}\n`,
      RECORD_DOCKER,
    );
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `docker buildx build --file api/Dockerfile --provenance=false --sbom=false --output type=docker,dest=${join(result.root, "images", "api.tar")} api`,
    );
    expect(callsOf(result)).toContain(
      `docker buildx build --file web/Dockerfile --provenance=false --sbom=false --output type=docker,dest=${join(result.root, "images", "web.api-v2.tar")} web`,
    );
    expect(callsOf(result)).not.toContain("metadata-file");
    expect(callsOf(result)).not.toContain("push");
    expect(callsOf(result)).not.toContain("type=image");
    expect(outputOf(result)).toContain("present=true");
  });

  it("builds with the BuildKit builder pinned by digest, and sign creates no builder", async () => {
    const body = await text();
    const pin = (job: string) => /--driver-opt image=(\S+)/.exec(job)?.[1];
    expect(pin(jobText(body, "build-image"))).toBe(
      "moby/buildkit:v0.35.1@sha256:baf6138eb8c37644800c7c913fba051e840ebb9ba13eaf92d92ef9a1712d0b4c",
    );
    expect(jobText(body, "sign")).not.toContain("docker buildx create");
    const result = await buildImages(`${DOCKERFILE_IMAGE}\n`, RECORD_DOCKER);
    expect(callsOf(result)).toContain(
      "docker buildx create --name app-images --driver docker-container",
    );
  });

  it("runs no build and reports present false when the application has no non-Jib image", async () => {
    const result = await buildImages("", RECORD_DOCKER);
    expect(result.status).toBe(0);
    expect(callsOf(result)).not.toContain("buildx build");
    expect(outputOf(result)).toContain("present=false");
  });

  it("stops at a failed build and reports nothing present", async () => {
    const result = await buildImages(`${DOCKERFILE_IMAGE}\n`, BUILD_FAILS);
    expect(result.status).not.toBe(0);
    expect(outputOf(result)).not.toContain("present=true");
  });
});

describe("build-image hands its tar files to the artifact only when it built one", () => {
  it("uploads oci-images for one day, failing on a missing file, and only when present is true", async () => {
    const job = jobText(await text(), "build-image");
    expect(job).toContain("name: oci-images");
    expect(job).toContain("path: ${{ runner.temp }}/images");
    expect(job).toContain("if-no-files-found: error");
    expect(job).toContain("retention-days: 1");
    expect(job).toContain("if: steps.images.outputs.present == 'true'");
  });

  it("reports present as a job output of build-image", async () => {
    expect(jobText(await text(), "build-image")).toContain(
      "present: ${{ steps.images.outputs.present }}",
    );
  });
});
