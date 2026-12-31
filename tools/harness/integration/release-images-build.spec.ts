import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupTemps,
  GUARD_NAME,
  RELEASE_BRANCH,
  runFilter,
  SCRIPT,
  workflow,
} from "./release-images-build-support.js";

afterAll(cleanupTemps);

describe("the release image build job of check", () => {
  const job = () => workflow("check.yml").jobs["release-images-build"];

  it("runs only on release_images, with a read-only token and no registry write", () => {
    const body = job();
    expect(body).toBeDefined();
    expect(body?.needs).toBe("changes");
    expect(body?.if).toBe("needs.changes.outputs.release_images == 'true'");
    expect(body?.["runs-on"]).toBe("ubuntu-latest");
    expect(body?.["timeout-minutes"]).toBe(30);
    expect(body?.permissions).toEqual({ contents: "read" });
    const text = JSON.stringify(body);
    expect(text).not.toContain("packages");
    expect(text).not.toContain("id-token");
    expect(text).not.toContain("secrets.");
    expect(text).not.toMatch(/docker login|docker push|cosign|ghcr\.io/);
    expect(body?.steps?.every((step) => step.if === undefined)).toBe(true);
  });

  it("runs the guard first, then checkout, the pinned toolchains and the build script", () => {
    const steps = job()?.steps ?? [];
    expect(steps[0]?.name).toBe(GUARD_NAME);
    const checkout = steps.find((step) =>
      step.uses?.startsWith("actions/checkout@"),
    );
    expect(checkout?.uses).toBe(
      "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    );
    expect(checkout?.with).toEqual({ "persist-credentials": false });
    const mise = steps.find((step) =>
      step.uses?.startsWith("jdx/mise-action@"),
    );
    expect(mise?.uses).toBe(
      "jdx/mise-action@b44d12e7d0d8ee7461bb893e1b1993500433185b",
    );
    expect(mise?.with?.install_args).toBe(
      "java@temurin-21.0.13.1+2.0.LTS java@temurin-25.0.2+10.0.LTS gradle@9.9.1",
    );
    const build = steps.find((step) => step.run === `bash ${SCRIPT}`);
    expect(build).toBeDefined();
    expect(steps.indexOf(build ?? {})).toBeGreaterThan(
      steps.indexOf(checkout ?? {}),
    );
  });

  it("stays in the needs list of the check aggregate, which passes a skipped job", () => {
    const check = workflow("check.yml").jobs.check;
    expect(check?.needs).toContain("release-images-build");
    expect(check?.if).toBe("always()");
  });
});

describe("the release_images filter of check", () => {
  it("sets release_images true for the release pull request in this repository", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: RELEASE_BRANCH,
      HEAD_REPO: "corekraft/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "123/merge",
    });
    expect(outputs.release_images).toBe("true");
  });

  it("sets release_images true for a workflow_dispatch on the release branch", () => {
    const outputs = runFilter({
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: RELEASE_BRANCH,
    });
    expect(outputs.release_images).toBe("true");
  });

  it("sets release_images false for a fork pull request with the same branch name", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: RELEASE_BRANCH,
      HEAD_REPO: "someone/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "123/merge",
    });
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a pull request on another branch", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: "feature/x",
      HEAD_REPO: "corekraft/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "124/merge",
    });
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a push run with no range, before the range check", () => {
    const outputs = runFilter(
      {
        EVENT_NAME: "push",
        HEAD_REF: RELEASE_BRANCH,
        REF_NAME: "main",
      },
      "false",
    );
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a workflow_dispatch on main", () => {
    const outputs = runFilter({
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: "main",
    });
    expect(outputs.release_images).toBe("false");
  });
});

describe("the release_images filter for a pull request that changes the build script", () => {
  it("sets release_images true for the release pull request in this repository that changes the build script", () => {
    const outputs = runFilter(
      {
        EVENT_NAME: "pull_request",
        HEAD_REF: RELEASE_BRANCH,
        HEAD_REPO: "corekraft/kore",
        REPOSITORY: "corekraft/kore",
        REF_NAME: "123/merge",
      },
      "true",
      `${SCRIPT}\n`,
    );
    expect(outputs.release_images).toBe("true");
  });

  it("sets release_images false for a fork pull request that changes the build script", () => {
    const outputs = runFilter(
      {
        EVENT_NAME: "pull_request",
        HEAD_REF: "feature/x",
        HEAD_REPO: "someone/kore",
        REPOSITORY: "corekraft/kore",
        REF_NAME: "123/merge",
      },
      "true",
      `${SCRIPT}\n`,
    );
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images true for a same-repo pull request on another branch that changes the build script", () => {
    const outputs = runFilter(
      {
        EVENT_NAME: "pull_request",
        HEAD_REF: "feature/x",
        HEAD_REPO: "corekraft/kore",
        REPOSITORY: "corekraft/kore",
        REF_NAME: "124/merge",
      },
      "true",
      `${SCRIPT}\n`,
    );
    expect(outputs.release_images).toBe("true");
  });
});
