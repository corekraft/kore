// The platform's app-images workflow checks out the platform at its own commit, read from the job's OIDC
// token, never at github.workflow_sha, which in a called workflow is the caller's commit. The resolve step
// runs under bash with a stub curl that returns a token, so each refusal is observed rather than read.
// Plan: infra/plans/2-implementation.md, ADR 0170, #1565.

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFileSystem } from "../../src/runtime/index.js";
import {
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";
import type { StepRun } from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const PLATFORM_SHA = "fedcba9876543210fedcba9876543210fedcba98";
const RESOLVE = "Resolve the platform commit from this workflow's own identity";

// An OIDC token as the runner's token endpoint returns it: {"value": "<header>.<claims>.<signature>"},
// with base64url segments and no padding, so the step's own decoding is exercised.
function tokenResponse(claims: Record<string, string>): string {
  const segment = (value: object): string =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return JSON.stringify({
    value: `${segment({ alg: "RS256" })}.${segment(claims)}.signature`,
  });
}

// Runs the resolve step with a stub curl that prints the given token response.
function resolvePlatform(body: string, response: string | null): StepRun {
  return runStep(body, RESOLVE, {
    env: (root) => ({
      GITHUB_OUTPUT: join(root, "github-output"),
      ...(response === null
        ? {}
        : {
            ACTIONS_ID_TOKEN_REQUEST_URL:
              "https://token.example.com/?api-version=2.0",
            ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
          }),
    }),
    stubs: {
      curl: `cat "$(dirname "$0")/../token.json"`,
    },
    setup: (root) => {
      writeFileSync(join(root, "token.json"), response ?? "");
    },
  });
}

describe("the app-images workflow checks out the platform at its own commit, not the caller's", () => {
  it("takes the platform ref from its own identity, never from github.workflow_sha, which is the caller's", async () => {
    const body = await text();
    expect(body).not.toMatch(/\$\{\{\s*github\.workflow_sha/);
    expect(body).toMatch(
      / {6}- name: Check out the platform at the commit the caller pinned\n[\s\S]*?ref: \$\{\{ steps\.platform\.outputs\.sha \}\}\n/,
    );
    expect(body.indexOf(RESOLVE)).toBeLessThan(
      body.indexOf("Check out the platform at the commit the caller pinned"),
    );
  });

  it("reads the commit from the OIDC token's job_workflow_sha claim for this workflow file", async () => {
    const result = resolvePlatform(
      await text(),
      tokenResponse({
        job_workflow_ref: `corekraft/kore/.github/workflows/app-images.yml@${PLATFORM_SHA}`,
        job_workflow_sha: PLATFORM_SHA,
      }),
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(
      await nodeFileSystem.readFile(join(result.root, "github-output")),
    ).toBe(`sha=${PLATFORM_SHA}\n`);
  });

  it("refuses a token that names another repository's workflow, and names the cause and the fix", async () => {
    const result = resolvePlatform(
      await text(),
      tokenResponse({
        job_workflow_ref: `someone/fork/.github/workflows/app-images.yml@${PLATFORM_SHA}`,
        job_workflow_sha: PLATFORM_SHA,
      }),
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "someone/fork/.github/workflows/app-images.yml",
    );
    expect(result.stderr).toContain(
      "corekraft/kore/.github/workflows/app-images.yml@<full commit SHA>",
    );
    expect(existsSync(join(result.root, "github-output"))).toBe(false);
  });

  it("refuses a token whose job_workflow_sha is not a 40-character commit", async () => {
    const result = resolvePlatform(
      await text(),
      tokenResponse({
        job_workflow_ref:
          "corekraft/kore/.github/workflows/app-images.yml@refs/heads/main",
        job_workflow_sha: "main",
      }),
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not a 40-character commit");
    expect(existsSync(join(result.root, "github-output"))).toBe(false);
  });

  it("refuses a job with no OIDC token, and names the id-token: write grant it needs", async () => {
    const result = resolvePlatform(await text(), null);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("id-token: write");
    expect(existsSync(join(result.root, "github-output"))).toBe(false);
  });
});
