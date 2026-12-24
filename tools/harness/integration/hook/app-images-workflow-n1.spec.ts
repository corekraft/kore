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
} from "./app-images-workflow-support.js";

const RUN = "Run the N-1 check on the range";
const EVAL =
  "Evaluate each image; a failing eval stops the run before any signature";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const BASE_COMMIT = "7d1b8d7d7d1b8d7d7d1b8d7d7d1b8d7d7d1b8d7d";

afterEach(removeStepRoots);

describe("the n1 job runs the app's own scripts, so it holds nothing to steal", () => {
  it("holds contents read and no other scope, so no id-token and no packages", async () => {
    const body = await text();
    expect(jobIds(body)).toContain("n1");
    expect(permissionsOf(jobText(body, "n1"))).toEqual(["contents: read"]);
  });

  it("names no secret, no token and no registry login", async () => {
    const n1 = jobText(await text(), "n1");
    for (const word of [
      "secrets.",
      "GITHUB_TOKEN",
      "id-token",
      "docker login",
      "cosign",
    ]) {
      expect(n1).not.toContain(word);
    }
  });

  it("waits for the base job and takes the platform commit from it", async () => {
    const n1 = jobText(await text(), "n1");
    expect(n1).toContain("    needs: base\n");
    expect(n1).toContain("ref: ${{ needs.base.outputs.platform }}");
  });

  it("checks the app out with its whole history, so the base commit is there", async () => {
    const n1 = jobText(await text(), "n1");
    expect(n1).toContain("fetch-depth: 0");
    expect(n1).toContain("persist-credentials: false");
  });

  it("starts a throwaway PostgreSQL pinned by digest, with a password made in the job and no ssl", async () => {
    const n1 = jobText(await text(), "n1");
    expect(n1).toMatch(
      /ghcr\.io\/cloudnative-pg\/postgresql:17\.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9/,
    );
    expect(n1).toContain("openssl rand");
    expect(n1).toContain("::add-mask::");
    expect(n1).toContain("sslmode=disable");
    expect(n1).not.toContain("postgres://");
  });
});

describe("every image that the n1 job pulls comes from ghcr.io by digest, so no registry limit can stop the signing path", () => {
  it("names no docker.io, no public.ecr.aws and no image without a registry", async () => {
    const n1 = jobText(await text(), "n1");
    expect(n1).not.toContain("docker.io");
    expect(n1).not.toContain("public.ecr.aws");
    expect(n1).not.toContain("TESTCONTAINERS_HUB_IMAGE_NAME_PREFIX");
    const images = [...n1.matchAll(/docker run[^\n]*/g)].flatMap((run) =>
      run[0]
        .split(/\s+/)
        .filter((word) => /@sha256:|^[a-z0-9-]+(:|$)/.test(word)),
    );
    expect(images.length).toBeGreaterThan(0);
    for (const image of images.filter((word) => word.includes("@sha256:"))) {
      expect(image).toMatch(/^ghcr\.io\//);
    }
  });

  it("turns Ryuk off for the previous suite, since the Testcontainers helper image would come from Docker Hub", async () => {
    const n1 = jobText(await text(), "n1");
    expect(n1).toContain('TESTCONTAINERS_RYUK_DISABLED: "true"');
  });
});

describe("the base commit comes from one place", () => {
  it("is read from the base job's bases output by the n1 job and the sign job, and only the base job reads the registry", async () => {
    const body = await text();
    expect(jobText(body, "n1")).toContain("${{ needs.base.outputs.bases }}");
    expect(jobText(body, "sign")).toContain("${{ needs.base.outputs.bases }}");
    for (const id of ["n1", "sign"]) {
      expect(jobText(body, id)).not.toContain("$ref:published-main");
      expect(jobText(body, id)).not.toContain("crane ls");
    }
    expect(jobText(body, "base")).toContain("published-main");
  });
});

function runCheck(
  body: string,
  images: unknown,
): { status: number | null; calls: string; stdout: string } {
  const result = runStep(body, RUN, {
    env: (root) => ({
      APP: join(root, "app"),
      KORE: join(root, "kore.js"),
      BASES: JSON.stringify({ bff: BASE_COMMIT, frontend: "1".repeat(40) }),
      KORE_EVAL_SCRATCH_DATABASE_URL: "scratch-database-placeholder",
    }),
    stubs: { mise: `echo "mise $*" >> "$(dirname "$0")/../calls"` },
    setup: (root) => {
      mkdirSync(join(root, "app"));
      writeFileSync(join(root, "app", "images.json"), JSON.stringify(images));
    },
  });
  const calls = join(result.root, "calls");
  return {
    status: result.status,
    calls: existsSync(calls) ? readFileSync(calls, "utf8") : "",
    stdout: result.stdout,
  };
}

describe("the n1 job gives kore n1 the base and the two executables of the image that carries the plan", () => {
  it("passes the carrier's base and its n1 executables from images.json", async () => {
    const run = runCheck(await text(), [
      { name: "frontend", carriesPlan: false },
      {
        name: "bff",
        carriesPlan: true,
        n1: {
          apply: "scripts/apply-migrations.sh",
          previousSuite: "scripts/previous-suite.sh",
        },
      },
    ]);
    expect(run.status).toBe(0);
    expect(run.calls).toContain(
      `--base ${BASE_COMMIT} --apply scripts/apply-migrations.sh --previous-suite scripts/previous-suite.sh`,
    );
  });

  it("leaves out an executable that images.json does not name, so kore n1 names it as missing when a migration is added", async () => {
    const run = runCheck(await text(), [
      { name: "bff", carriesPlan: true, n1: { apply: "scripts/apply.sh" } },
    ]);
    expect(run.status).toBe(0);
    expect(run.calls).toContain(
      `--base ${BASE_COMMIT} --apply scripts/apply.sh`,
    );
    expect(run.calls).not.toContain("--previous-suite");
  });

  it("ends at once, and says so, when no image carries the plan, since eval then asks for no N-1 result", async () => {
    const run = runCheck(await text(), [
      { name: "frontend", carriesPlan: false },
    ]);
    expect(run.status).toBe(0);
    expect(run.calls).toBe("");
    expect(run.stdout).toContain("no image carries the plan");
  });
});

describe("the sign job needs n1 and gives its result to kore eval", () => {
  it("lists n1 in its needs", async () => {
    expect(jobText(await text(), "sign")).toContain(
      "    needs: [base, n1, build-jib, build-image, scan]\n",
    );
  });

  it("passes the result of the n1 job to kore eval, even when it is empty", async () => {
    const body = jobText(await text(), "sign");
    expect(body).toContain("N1_RESULT: ${{ needs.n1.result }}");
    expect(body).toContain('--n1-result="$N1_RESULT"');
  });

  it.each(["success", "failure", "skipped", "cancelled", ""])(
    "hands the n1 result %j to every kore eval call",
    async (result) => {
      const run = runStep(await text(), EVAL, {
        env: (root) => ({
          OUT: join(root, "out"),
          REGISTRY: "ghcr.io",
          SHA,
          BASES: JSON.stringify({ api: "1".repeat(40) }),
          APP: join(root, "app"),
          KORE: join(root, "kore.js"),
          PLAINTEXT_SCAN: "false",
          N1_RESULT: result,
        }),
        stubs: {
          docker: `echo "manifest unknown" >&2; exit 1`,
          mise: `echo "mise $*" >> "$(dirname "$0")/../calls"`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "plan.json"),
            JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
          );
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: "ghcr.io/corekraft/kore/api", digest: `sha256:${"a".repeat(64)}`, carriesPlan: true })}\n`,
          );
        },
      });
      expect(run.status).toBe(0);
      expect(readFileSync(join(run.root, "calls"), "utf8")).toContain(
        `--n1-result=${result} `,
      );
    },
  );
});
