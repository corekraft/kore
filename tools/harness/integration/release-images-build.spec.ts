import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupTemps,
  GUARD_NAME,
  RELEASE_BRANCH,
  repo,
  runBuild,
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

function tokens(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );
}

function normalizeContext(context: string): string {
  return context.startsWith("$") || context.startsWith("/")
    ? "<temporary>"
    : context;
}

function dockerInput(args: string[]): string {
  let file = "";
  let context = "";
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--file" || arg === "-f") {
      file = args[i + 1] ?? "";
      i += 1;
    } else if (arg === "--tag" || arg === "-t") {
      i += 1;
    } else if (!arg.startsWith("-")) {
      context = arg;
    }
  }
  const normalized = normalizeContext(context);
  const dockerfile = file === "" ? `${normalized}/Dockerfile` : file;
  return `docker ${dockerfile} ${normalized}`;
}

function gradleProject(args: string[], workingDirectory: string): string {
  let project = workingDirectory === "" ? "." : workingDirectory;
  let hasTask = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "-p" || arg === "--project-dir") {
      project = args[i + 1] ?? project;
      i += 1;
    } else if (!arg.startsWith("-")) {
      hasTask = true;
    }
  }
  return hasTask ? project : "";
}

function inputsFrom(
  lines: Array<{ line: string; workingDirectory: string }>,
): string[] {
  const inputs = new Set<string>();
  for (const { line, workingDirectory } of lines) {
    const cmd = tokens(line.trim());
    if (cmd[0] === "docker" && cmd[1] === "build") {
      inputs.add(dockerInput(cmd.slice(2)));
    }
    const at = cmd.indexOf("gradle");
    if (at >= 0) {
      const project = gradleProject(cmd.slice(at + 1), workingDirectory);
      if (project !== "") {
        inputs.add(`gradle ${project}`);
      }
    }
  }
  return [...inputs].sort();
}

function releaseInputs(): string[] {
  const steps = workflow("release.yaml").jobs.release?.steps ?? [];
  return inputsFrom(
    steps.flatMap((step) =>
      (step.run ?? "").split("\n").map((line) => ({
        line,
        workingDirectory: step["working-directory"] ?? "",
      })),
    ),
  );
}

function scriptInputs(calls: string[]): string[] {
  return inputsFrom(
    calls.map((line) => ({ line, workingDirectory: "" })),
  );
}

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

describe("the release image build script", () => {
  it("builds the release job's images with its Dockerfiles, contexts and Gradle projects", () => {
    const run = runBuild();
    expect(run.status, run.stderr).toBe(0);
    expect(run.context).not.toBe("");
    expect(run.jar).toBe("present");
    expect(scriptInputs(run.calls)).toEqual(releaseInputs());
    expect(existsSync(run.context)).toBe(false);
  });

  it("logs in, pushes and signs nothing, and names no registry", () => {
    const script = readFileSync(join(repo, SCRIPT), "utf8");
    expect(script).not.toMatch(
      /docker login|docker push|cosign|ghcr\.io|registry/i,
    );
    const run = runBuild();
    expect(run.status, run.stderr).toBe(0);
    expect(
      run.calls.filter(
        (call) =>
          call.startsWith("docker login") ||
          call.startsWith("docker push") ||
          call.startsWith("cosign"),
      ),
    ).toEqual([]);
  });

  it("exits non-zero when a Docker build fails", () => {
    const run = runBuild({ FAIL_DOCKER: "1" });
    expect(run.status, run.stderr).toBe(1);
    expect(run.calls).toContain(
      "docker build --tag kore-release-check/reference:check apps/reference",
    );
  });
});
