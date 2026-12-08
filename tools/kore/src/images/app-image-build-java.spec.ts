import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, CommandTimeoutError } from "../runtime/index.js";
import {
  build,
  fakeRunner,
  healthyReplies,
  javaCommand,
  javaTwentyFive,
  lines,
  resetMocks,
  startedBuildTool,
} from "./app-image-build.fixtures.js";

vi.mock("./local-image-args.js");
vi.mock("./local-publish.js");

beforeEach(resetMocks);

test("a Java other than 25 is refused, and the error gives the mise command that runs JDK 25", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [javaCommand]: {
      stdout: "",
      stderr: 'openjdk version "21.0.5" 2024-10-15\n',
      code: 0,
    },
  });

  await expect(build(runner)).rejects.toThrow(
    "mise exec java@temurin-25.0.2+10.0.LTS -- ",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a java that exits non-zero, for example with no default Java set, is refused with the mise command that runs JDK 25, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [javaCommand]: new CommandError("java", ["-version"], {
      stdout: "",
      stderr: "no default java is set",
      code: 1,
    }),
  });

  await expect(build(runner)).rejects.toThrow(
    "mise exec java@temurin-25.0.2+10.0.LTS -- ",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a java that is not on PATH or under JAVA_HOME is refused with the mise command that runs JDK 25, and no build tool starts", async () => {
  const missing = Object.assign(new Error("spawn java ENOENT"), {
    code: "ENOENT",
  });
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [javaCommand]: missing,
  });

  await expect(build(runner)).rejects.toThrow(
    "mise exec java@temurin-25.0.2+10.0.LTS -- ",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a java that hangs until its timeout is rethrown and not reported as a Java that did not run", async () => {
  const timedOut = new CommandTimeoutError(
    "java",
    ["-version"],
    { stdout: "", stderr: "", code: 124 },
    1000,
    false,
  );
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [javaCommand]: timedOut,
  });

  await expect(build(runner)).rejects.toBe(timedOut);
  expect(startedBuildTool(calls)).toBe(false);
});

test("a failure to read Java that is neither a failing command nor a missing binary is rethrown unchanged", async () => {
  const unexpected = new Error("EACCES: permission denied");
  const { runner } = fakeRunner({
    ...healthyReplies(),
    [javaCommand]: unexpected,
  });

  await expect(build(runner)).rejects.toBe(unexpected);
});

test("JAVA_HOME selects the java that Gradle will run, so that is the one whose version is read", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    "/jdk/bin/java -version": {
      stdout: "",
      stderr: `${javaTwentyFive}\n`,
      code: 0,
    },
  });

  await build(runner, { env: { JAVA_HOME: "/jdk" } });

  expect(lines(calls)).toContain("/jdk/bin/java -version");
  expect(lines(calls)).not.toContain(javaCommand);
});
