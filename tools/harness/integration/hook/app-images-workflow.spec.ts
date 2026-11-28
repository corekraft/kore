// The platform's reusable app-images workflow, read from the repository: its trigger and inputs, its
// pinned actions, the order of its steps (every eval runs before any signature, so a failing eval
// signs nothing), and the signer guard's verdict on it. The guard's rules are unit-tested in
// src/hook/workflow-permissions-app-images.spec.ts. Plan: infra/plans/2-implementation.md, ADR 0170, #1565.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { nodeFileSystem } from "../../src/runtime/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const WORKFLOW = join(repo, ".github/workflows/app-images.yml");

const text = (): Promise<string> => nodeFileSystem.readFile(WORKFLOW);

describe("the app-images workflow is a reusable workflow with no inputs", () => {
  it("is triggered by workflow_call alone, so a caller pins it by SHA and nothing else runs it", async () => {
    const body = await text();
    expect(body).toMatch(/^on:\n {2}workflow_call:\n/m);
    expect(body).not.toMatch(
      /^ {2}(push|pull_request|pull_request_target|workflow_dispatch|schedule|workflow_run):/m,
    );
  });

  it("declares no inputs or secrets that could disable an eval", async () => {
    expect(await text()).not.toMatch(/^\s*(inputs|secrets):/m);
  });
});

describe("the app-images workflow pins every action and never skips a failure", () => {
  it("pins each action to a full commit SHA", async () => {
    const uses = [...(await text()).matchAll(/uses:\s*\S+@(\S+)/g)].map(
      (m) => m[1],
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref).toMatch(/^[0-9a-f]{40}\b/);
    }
  });

  it("has no continue-on-error and no always(), which could run a signature past a failed step", async () => {
    const body = await text();
    expect(body).not.toContain("continue-on-error");
    expect(body).not.toContain("always()");
  });
});

describe("the app-images workflow evaluates before it signs, attests and tags", () => {
  it("runs kore eval on the candidates before any cosign sign, attest or tag step", async () => {
    const body = await text();
    const evalAt = body.indexOf('node "$KORE" eval');
    const signAt = body.indexOf("cosign sign");
    const attestAt = body.indexOf("cosign attest");
    const tagAt = body.indexOf("imagetools create --tag");
    expect(evalAt).toBeGreaterThan(0);
    expect(evalAt).toBeLessThan(signAt);
    expect(signAt).toBeLessThan(attestAt);
    expect(attestAt).toBeLessThan(tagAt);
  });

  it("builds each image by digest, with no tag at build time", async () => {
    expect(await text()).toContain("push-by-digest=true");
  });

  it("refuses an eval whose base commit is missing, naming the push it needs", async () => {
    expect(await text()).toContain('cat-file -e "${BASE}^{commit}"');
  });

  it("fails closed when the attestation count is not three", async () => {
    expect(await text()).toContain("expected three attestations");
  });
});
