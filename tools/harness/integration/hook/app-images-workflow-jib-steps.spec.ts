import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  text,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const DIGEST = `sha256:${"a".repeat(64)}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const REF = "ghcr.io/corekraft/kore/bff";
const CHECK_NAMES = "Read the Jib entries of images.json and check their names";
const BUILD_JIB = "Build each Jib image and save it as a tar file";
const SIGN_BUILD = "Push each image tar file by digest, with no tag";
const JIB_ENTRY = {
  name: "bff",
  context: "bff",
  builder: "jib",
  carriesPlan: true,
};
const BFF_LINE = `${JSON.stringify({ name: "bff", context: "bff" })}\n`;
const SAVE_DOCKER = `echo "docker $*" >> "$HOME/calls"
if [[ "$1" == save ]]; then
  while [[ $# -gt 0 ]]; do
    if [[ "$1" == --output ]]; then : > "$2"; fi
    shift
  done
fi`;

function callsOf(result: StepRun): string {
  const file = join(result.root, "calls");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function outputOf(result: StepRun): string {
  const file = join(result.root, "github-output");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function gradlewIn(root: string, script: string): void {
  mkdirSync(join(root, "app", "bff"), { recursive: true });
  writeFileSync(join(root, "app", "bff", "gradlew"), script, { mode: 0o755 });
}

function jibFolder(root: string): void {
  mkdirSync(join(root, "app", "bff"), { recursive: true });
  writeFileSync(join(root, "app", "bff", "gradlew"), "#!/usr/bin/env bash\n");
  writeFileSync(join(root, "app", "bff", "build.gradle.kts"), "");
}

function checkNames(
  imagesJson: string,
  folders: (root: string) => void = jibFolder,
): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, CHECK_NAMES, {
      env: (root) => ({
        APP: join(root, "app"),
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      setup: (root) => {
        mkdirSync(join(root, "app"));
        writeFileSync(join(root, "app", "images.json"), imagesJson);
        folders(root);
      },
    }),
  );
}

function buildJib(entries: string, gradlew: string): Promise<StepRun> {
  return text().then((body) =>
    runStep(body, BUILD_JIB, {
      env: (root) => ({
        APP: join(root, "app"),
        GITHUB_OUTPUT: join(root, "github-output"),
      }),
      stubs: { docker: SAVE_DOCKER },
      cwd: (root) => join(root, "app"),
      setup: (root) => {
        gradlewIn(root, gradlew);
        writeFileSync(join(root, "jib-entries.ndjson"), entries);
      },
    }),
  );
}

describe("build-jib refuses a Jib entry its own rule does not allow, and names the fix", () => {
  it("refuses an entry whose name is not a lowercase label, names it, and sets no count", async () => {
    const result = await checkNames(
      JSON.stringify([{ ...JIB_ENTRY, name: "Bad_Name" }]),
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Bad_Name");
    expect(result.stderr).toContain("Rename it");
    expect(outputOf(result)).not.toContain("count=");
  });

  it("refuses a Jib entry whose context has no gradlew, names the entry and the fix, and sets no count", async () => {
    const result = await checkNames(JSON.stringify([JIB_ENTRY]), (root) => {
      mkdirSync(join(root, "app", "bff"), { recursive: true });
      writeFileSync(join(root, "app", "bff", "build.gradle.kts"), "");
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("bff");
    expect(result.stderr).toContain("gradlew");
    expect(outputOf(result)).not.toContain("count=");
  });

  it("refuses images.json that is not a JSON list, and names the fix", async () => {
    const result = await checkNames("{not a list");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("images.json");
    expect(result.stderr).toContain("JSON list");
  });

  it("leaves an entry that is not an object for kore app-images to report, and counts no Jib image", async () => {
    const result = await checkNames(JSON.stringify(["x"]), () => {});
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=0");
  });

  it("lets a Dockerfile-only app through with a count of zero", async () => {
    const result = await checkNames(
      JSON.stringify([
        {
          name: "api",
          context: "api",
          dockerfile: "api/Dockerfile",
          carriesPlan: true,
        },
      ]),
      () => {},
    );
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=0");
  });

  it("counts the Jib entries and writes only them for the build, leaving the Dockerfile entries out", async () => {
    const result = await checkNames(
      JSON.stringify([
        {
          name: "api",
          context: "api",
          dockerfile: "api/Dockerfile",
          carriesPlan: true,
        },
        JIB_ENTRY,
      ]),
    );
    expect(result.status).toBe(0);
    expect(outputOf(result)).toContain("count=1");
    const entries = readFileSync(
      join(result.root, "jib-entries.ndjson"),
      "utf8",
    ).trimEnd();
    expect(entries.split("\n")).toHaveLength(1);
    expect(entries).toContain('"name":"bff"');
    expect(entries).not.toContain("api");
  });
});

describe("build-jib saves a Jib image as a tar file, in its context, and reports it present", () => {
  it("runs the Gradle wrapper in the context folder, saves bff as a tar file, and reports present", async () => {
    const result = await buildJib(
      BFF_LINE,
      `#!/usr/bin/env bash\necho "gradlew $* in $PWD" >> "$HOME/calls"\n`,
    );
    expect(result.status).toBe(0);
    expect(callsOf(result)).toContain(
      `gradlew --no-daemon jibDockerBuild --image=kore-jib/bff:build in ${join(result.root, "app", "bff")}`,
    );
    expect(callsOf(result)).toContain(
      `docker save --output ${join(result.root, "jib", "bff.tar")} kore-jib/bff:build`,
    );
    expect(existsSync(join(result.root, "jib", "bff.tar"))).toBe(true);
    expect(outputOf(result)).toContain("present=true");
  });
});

describe("build-jib saves no tar file when its build fails or it has no Jib entry", () => {
  it("stops at a failed Gradle build, saves no tar file, and reports nothing present", async () => {
    const result = await buildJib(BFF_LINE, "#!/usr/bin/env bash\nexit 1\n");
    expect(result.status).not.toBe(0);
    expect(existsSync(join(result.root, "jib", "bff.tar"))).toBe(false);
    expect(outputOf(result)).not.toContain("present=true");
  });

  it("runs nothing and reports present false when the app has no Jib entry", async () => {
    const result = await buildJib("", "#!/usr/bin/env bash\nexit 1\n");
    expect(result.status).toBe(0);
    expect(callsOf(result)).toBe("");
    expect(outputOf(result)).toContain("present=false");
  });
});

const MISE_CRANE = (digest: string) => `echo "mise $*" >> "$HOME/calls"
if [[ "$3" == crane && "$4" == digest ]]; then echo "${digest}"; fi`;
const DOCKER_IMAGETOOLS = (imagetools: string) =>
  `if [[ "$2" == "imagetools" ]]; then ${imagetools}; fi
echo "docker $*" >> "$HOME/calls"`;
const UNKNOWN = 'echo "manifest unknown" >&2; exit 1';

async function signBuild(options: {
  readonly imagetools: string;
  readonly digest: string;
  readonly tar: boolean;
}): Promise<StepRun> {
  const body = await text();
  return runStep(body, SIGN_BUILD, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      REPO: "corekraft/kore",
      IMAGE_NAMESPACE: "corekraft/kore",
      SHA,
      GITHUB_WORKSPACE: root,
    }),
    stubs: {
      docker: DOCKER_IMAGETOOLS(options.imagetools),
      mise: MISE_CRANE(options.digest),
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      mkdirSync(join(root, "platform"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3" }),
      );
      writeFileSync(
        join(root, "out", "images.ndjson"),
        `${JSON.stringify(JIB_ENTRY)}\n`,
      );
      if (options.tar) {
        mkdirSync(join(root, "jib"));
        writeFileSync(join(root, "jib", "bff.tar"), "tar");
      }
    },
  });
}

describe("sign refuses a Jib image it cannot read, and signs nothing", () => {
  it("refuses a Jib image with no tar file from build-jib, and digests, pushes and signs nothing", async () => {
    const result = await signBuild({
      imagetools: UNKNOWN,
      digest: DIGEST,
      tar: false,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("bff: no Jib image tar file");
    expect(result.stderr).toContain("build-jib");
    expect(callsOf(result)).not.toContain("crane");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toBe("");
  });

  it("refuses a Jib digest that is not a sha256 digest, and pushes nothing", async () => {
    const result = await signBuild({
      imagetools: UNKNOWN,
      digest: "not-a-digest",
      tar: true,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "bff: crane did not report a sha256 digest",
    );
    expect(callsOf(result)).not.toContain("crane push");
  });
});

describe("sign pushes a Jib image by digest, with no tag, and records it", () => {
  it("digests the tar with crane and pushes it by digest with no tag, then records the candidate", async () => {
    const result = await signBuild({
      imagetools: UNKNOWN,
      digest: DIGEST,
      tar: true,
    });
    expect(result.status).toBe(0);
    const tar = join(result.root, "jib", "bff.tar");
    expect(callsOf(result)).toContain(
      `mise exec -- crane digest --tarball ${tar}`,
    );
    expect(callsOf(result)).toContain(
      `mise exec -- crane push ${tar} ${REF}@${DIGEST}`,
    );
    expect(callsOf(result)).not.toContain("buildx build");
    const candidates = readFileSync(
      join(result.root, "out", "candidates.ndjson"),
      "utf8",
    );
    expect(candidates).toContain(`"ref":"${REF}"`);
    expect(candidates).toContain(`"digest":"${DIGEST}"`);
  });
});

describe("a rerun skips a Jib image whose version tag already exists", () => {
  it("skips it, so a rerun neither pushes nor re-signs it", async () => {
    const result = await signBuild({
      imagetools: `echo "${DIGEST}"; exit 0`,
      digest: DIGEST,
      tar: true,
    });
    expect(result.status).toBe(0);
    expect(callsOf(result)).not.toContain("crane push");
    expect(
      readFileSync(join(result.root, "out", "candidates.ndjson"), "utf8"),
    ).toBe("");
  });
});
