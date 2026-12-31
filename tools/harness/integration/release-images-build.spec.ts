import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  type BuildRun,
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

const TEMPORARY = "<temporary>";
const RUNNER_JDK_MAJOR = "21";

function tokens(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );
}

const ALLOWED_DIFFERENCES = {
  gradleTask: {
    release: "jib",
    script: "jibDockerBuild",
    reason:
      "The release job pushes its image with jib. The check builds the same image locally with jibDockerBuild. The check pushes nothing.",
  },
  projectForm: {
    reason:
      "The release job sets the Gradle project with a working directory. The build script sets it with -p.",
  },
  temporaryContext: {
    reason:
      "The release job and the build script copy the Keycloak session mapper to a temporary context. Each one uses its own path.",
  },
  imageTag: {
    reason:
      "Each image has its own tag. The release job uses a release tag. The check uses check. The script leaves out each tag and each --image value.",
  },
  kotlinBffJdk: {
    reason:
      "The kotlin-bff release step runs on the runner's JDK 21. It checks the major version only. It takes Gradle from the mise file. The script must match that Gradle pin and use JDK 21.",
  },
};

type Side = "release" | "script";
type Call = { text: string; project?: string; pins: string[] };
type Line = { line: string; workingDirectory: string };

function isPin(token: string): boolean {
  return token.startsWith("java@") || token.startsWith("gradle@");
}

function jdkMajor(pin: string): string {
  return pin.replace(/^java@temurin-(\d+)\..*$/, "java@$1");
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

function notIn(list: string[], other: string[]): string[] {
  const rest = [...other];
  const absent: string[] = [];
  for (const item of list) {
    const at = rest.indexOf(item);
    if (at === -1) {
      absent.push(item);
    } else {
      rest.splice(at, 1);
    }
  }
  return absent;
}

function dockerCall(args: string[]): Call {
  const kept: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--tag" || arg === "-t") {
      i += 1;
    } else {
      kept.push(arg);
    }
  }
  const context = kept.pop() ?? "";
  kept.push(context.startsWith("$") ? TEMPORARY : context);
  return { text: ["docker", "build", ...kept].join(" "), pins: [] };
}

function gradleCall(
  args: string[],
  workingDirectory: string,
  prefix: string[],
  side: Side,
): Call | undefined {
  let project = workingDirectory === "" ? "." : workingDirectory;
  const kept: string[] = [];
  let hasTask = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "-p" || arg === "--project-dir") {
      project = args[i + 1] ?? project;
      i += 1;
    } else if (!arg.startsWith("--image=")) {
      if (!arg.startsWith("-")) {
        hasTask = true;
      }
      const isReleaseTask =
        side === "release" && arg === ALLOWED_DIFFERENCES.gradleTask.release;
      kept.push(
        isReleaseTask ? ALLOWED_DIFFERENCES.gradleTask.script : arg,
      );
    }
  }
  if (!hasTask) {
    return undefined;
  }
  return {
    text: `${project}: gradle ${kept.join(" ")}`,
    project,
    pins: prefix.filter(isPin),
  };
}

function callsFrom(lines: Line[], side: Side): Call[] {
  return lines.flatMap(({ line, workingDirectory }) => {
    const cmd = tokens(line.trim());
    const calls: Array<Call | undefined> = [];
    if (cmd[0] === "docker" && cmd[1] === "build") {
      calls.push(dockerCall(cmd.slice(2)));
    }
    const at = cmd.indexOf("gradle");
    if (at >= 0) {
      calls.push(
        gradleCall(cmd.slice(at + 1), workingDirectory, cmd.slice(0, at), side),
      );
    }
    return calls.filter((call): call is Call => call !== undefined);
  });
}

function releaseCalls(): Call[] {
  const steps = workflow("release.yaml").jobs.release?.steps ?? [];
  return callsFrom(
    steps.flatMap((step) =>
      (step.run ?? "").split("\n").map((line) => ({
        line,
        workingDirectory: step["working-directory"] ?? "",
      })),
    ),
    "release",
  );
}

function scriptCalls(calls: string[]): Call[] {
  return callsFrom(
    calls.map((line) => ({ line, workingDirectory: "" })),
    "script",
  );
}

function miseGradle(): string {
  const pin: unknown = JSON.parse(
    execFileSync(
      "yq",
      ["-p", "toml", "-o=json", ".tools.gradle", join(repo, ".mise.toml")],
      { encoding: "utf8" },
    ),
  );
  if (typeof pin !== "string") {
    throw new Error(
      ".mise.toml has no gradle pin under [tools]. Add gradle = \"9.9.1\" there, or update the release image build spec to read the new pin.",
    );
  }
  return pin;
}

function pinFailures(script: Call[], release: Call[]): string[] {
  return release.flatMap((call) => {
    const project = call.project;
    const scriptCall = script.find((item) => item.project === project);
    if (project === undefined || scriptCall === undefined) {
      return [];
    }
    if (call.pins.length > 0) {
      return sameList(call.pins, scriptCall.pins)
        ? []
        : [
            `Pins differ for ${project}: the release job runs ${call.pins.join(" ")}, and the build script runs ${scriptCall.pins.join(" ")}. Make the script use the release job's JDK and Gradle.`,
          ];
    }
    const expected = [`java@${RUNNER_JDK_MAJOR}`, `gradle@${miseGradle()}`];
    const have = scriptCall.pins.map(jdkMajor);
    return sameList(expected, have)
      ? []
      : [
          `Pins differ for ${project}: the build script runs ${have.join(" ")}, and the mise file expects ${expected.join(" ")}. Make the script use the pins in the mise file, with JDK ${RUNNER_JDK_MAJOR} from the runner.`,
        ];
  });
}

function gateFailures(calls: string[]): string[] {
  const release = releaseCalls();
  const script = scriptCalls(calls);
  const releaseTexts = release.map((call) => call.text);
  const scriptTexts = script.map((call) => call.text);
  return [
    ...notIn(scriptTexts, releaseTexts).map(
      (text) =>
        `Only the build script runs: ${text}. Give the release job the same argument list, or remove the call from the script.`,
    ),
    ...notIn(releaseTexts, scriptTexts).map(
      (text) =>
        `Only the release job runs: ${text}. Give the build script the same argument list, or add the call to the script.`,
    ),
    ...pinFailures(script, release),
  ];
}

function recordedCalls(run: BuildRun): string[] {
  return run.context === ""
    ? run.calls
    : run.calls.map((call) => call.split(run.context).join(TEMPORARY));
}

function replaceCall(calls: string[], from: string, to: string): string[] {
  if (!calls.some((call) => call.includes(from))) {
    throw new Error(
      `No recorded build call contains "${from}". Check that ${SCRIPT} still runs it.`,
    );
  }
  return calls.map((call) => call.replace(from, to));
}

function dropCall(calls: string[], text: string): string[] {
  if (!calls.includes(text)) {
    throw new Error(
      `No recorded build call is "${text}". Check that ${SCRIPT} still runs it.`,
    );
  }
  return calls.filter((call) => call !== text);
}

describe("the release image build script", () => {
  it("gives the build script the same full argument list as the release job", () => {
    const run = runBuild();
    expect(run.status, run.stderr).toBe(0);
    expect(run.context).not.toBe("");
    expect(run.jar).toBe("present");
    expect(gateFailures(recordedCalls(run))).toEqual([]);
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

describe("the gate that compares the build script with the release job", () => {
  it("fails when a build call adds a flag that the release job does not pass", () => {
    const calls = replaceCall(
      recordedCalls(runBuild()),
      "docker build --tag kore-release-check/reference:check apps/reference",
      "docker build --pull --tag kore-release-check/reference:check apps/reference",
    );
    expect(gateFailures(calls)).toEqual([
      "Only the build script runs: docker build --pull apps/reference. Give the release job the same argument list, or remove the call from the script.",
      "Only the release job runs: docker build apps/reference. Give the build script the same argument list, or add the call to the script.",
    ]);
  });

  it("fails when the Keycloak Gradle build runs on another JDK than the release job", () => {
    const calls = replaceCall(
      recordedCalls(runBuild()),
      "java@temurin-25.0.2+10.0.LTS",
      "java@temurin-21.0.13.1+2.0.LTS",
    );
    expect(gateFailures(calls)).toEqual([
      "Pins differ for images/keycloak/session-mapper: the release job runs java@temurin-25.0.2+10.0.LTS gradle@9.9.1, and the build script runs java@temurin-21.0.13.1+2.0.LTS gradle@9.9.1. Make the script use the release job's JDK and Gradle.",
    ]);
  });

  it("fails when the build script drops a build that the release job runs", () => {
    const calls = dropCall(
      recordedCalls(runBuild()),
      "docker build --tag kore-release-check/reference:check apps/reference",
    );
    expect(gateFailures(calls)).toEqual([
      "Only the release job runs: docker build apps/reference. Give the build script the same argument list, or add the call to the script.",
    ]);
  });

  it("fails when the kotlin-bff build runs on another Gradle than the template's mise file", () => {
    const calls = replaceCall(
      recordedCalls(runBuild()),
      "gradle@9.9.1 -- gradle --no-daemon -p templates/kotlin-bff",
      "gradle@9.8.0 -- gradle --no-daemon -p templates/kotlin-bff",
    );
    expect(gateFailures(calls)).toEqual([
      "Pins differ for templates/kotlin-bff: the build script runs java@21 gradle@9.8.0, and the mise file expects java@21 gradle@9.9.1. Make the script use the pins in the mise file, with JDK 21 from the runner.",
    ]);
  });
});
