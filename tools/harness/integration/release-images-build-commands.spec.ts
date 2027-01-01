import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  dropCall,
  gateFailures,
  pinFailures,
  recordedCalls,
  releaseCalls,
  replaceCall,
  scriptCalls,
} from "./release-images-build-gate-support.js";
import {
  cleanupTemps,
  repo,
  runBuild,
  SCRIPT,
} from "./release-images-build-support.js";

afterAll(cleanupTemps);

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

  it("fails when a second release call for the same project runs other pins", () => {
    const release = releaseCalls();
    const sessionMapper = release.find(
      (call) => call.project === "images/keycloak/session-mapper",
    );
    if (sessionMapper === undefined) {
      throw new Error(
        "The release job has no session mapper Gradle call. Keep that call or update the release image build spec.",
      );
    }
    const changed = {
      ...sessionMapper,
      pins: ["java@temurin-25.0.2+10.0.LTS", "gradle@9.8.0"],
    };
    expect(
      pinFailures(scriptCalls(recordedCalls(runBuild())), [
        sessionMapper,
        changed,
      ]),
    ).toEqual([
      "Pins differ for images/keycloak/session-mapper: the release job runs java@temurin-25.0.2+10.0.LTS gradle@9.8.0, and the build script runs java@temurin-25.0.2+10.0.LTS gradle@9.9.1. Make the script use the release job's JDK and Gradle.",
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
