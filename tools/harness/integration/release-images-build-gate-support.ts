import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  type BuildRun,
  repo,
  SCRIPT,
  workflow,
} from "./release-images-build-support.js";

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

const isPin = (token: string): boolean =>
  token.startsWith("java@") || token.startsWith("gradle@");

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
      kept.push(isReleaseTask ? ALLOWED_DIFFERENCES.gradleTask.script : arg);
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

export function releaseCalls(): Call[] {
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

export function scriptCalls(calls: string[]): Call[] {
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
      '.mise.toml has no gradle pin under [tools]. Add gradle = "9.9.1" there, or update the release image build spec to read the new pin.',
    );
  }
  return pin;
}

export function pinFailures(script: Call[], release: Call[]): string[] {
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

export function gateFailures(calls: string[]): string[] {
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

export function recordedCalls(run: BuildRun): string[] {
  return run.context === ""
    ? run.calls
    : run.calls.map((call) => call.split(run.context).join(TEMPORARY));
}

export function replaceCall(
  calls: string[],
  from: string,
  to: string,
): string[] {
  if (!calls.some((call) => call.includes(from))) {
    throw new Error(
      `No recorded build call contains "${from}". Check that ${SCRIPT} still runs it.`,
    );
  }
  return calls.map((call) => call.replace(from, to));
}

export function dropCall(calls: string[], text: string): string[] {
  if (!calls.includes(text)) {
    throw new Error(
      `No recorded build call is "${text}". Check that ${SCRIPT} still runs it.`,
    );
  }
  return calls.filter((call) => call !== text);
}
