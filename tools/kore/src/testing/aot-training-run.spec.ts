import { describe, expect, test, vi } from "vitest";
import { AotTrainingRuns, type BuildFiles } from "./aot-training-run.js";

const APP_MOUNT = '"--volume", "$appMount:/app",';
const USER = '"--user", "65532",';
const APP_FOLDER_DECLARATION =
  'val appMount = imageStage.get().dir("app").asFile';

const BUILD_FILE = `${APP_FOLDER_DECLARATION}

val aotTraining by tasks.registering(Exec::class) {
    commandLine(
        dockerJava(
            "-XX:AOTCacheOutput=/app/aot/app.aot",
            "-cp", classPath,
            "dev.kore.lanes.ApplicationKt",
        ),
    )
}

fun dockerJava(vararg javaArgs: String) =
    listOf(
        "docker", "run", "--rm", ${USER}
        ${APP_MOUNT}
        graalvmBase,
        "java", agentFlag,
    ) + javaArgs
`;

function buildFileWith(dockerRunArgs: string): string {
  return BUILD_FILE.replace(USER, `${USER} ${dockerRunArgs}`);
}

function filesOf(files: Record<string, string>): BuildFiles {
  return {
    list: vi.fn(async () => Object.keys(files)),
    read: vi.fn(async (path: string) => {
      const text = files[path];
      if (text === undefined) {
        throw new Error(`the fake has no build file at ${path}`);
      }
      return text;
    }),
  };
}

async function checkOf(files: Record<string, string>) {
  return new AotTrainingRuns(filesOf(files)).check();
}

const APP = "apps/lanes/build.gradle.kts";

describe("AotTrainingRuns passes a training run that gets no environment and mounts only the app folder", () => {
  test("passes a build file whose training run mounts only the app folder", async () => {
    const check = await checkOf({ [APP]: BUILD_FILE });
    expect(check.checked).toEqual([APP]);
    expect(check.findings).toEqual([]);
  });
});

describe("AotTrainingRuns refuses a training run that passes an environment value into the container", () => {
  test.each([
    ["--env", '"--env", "KORE_MODE=prod",'],
    ["-e", '"-e", "KORE_MODE=prod",'],
    ["--env-file", '"--env-file", "/run/training.env",'],
  ])("refuses a training run that passes %s", async (flag, args) => {
    const check = await checkOf({ [APP]: buildFileWith(args) });
    expect(check.findings).toHaveLength(1);
    expect(check.findings[0]).toContain(APP);
    expect(check.findings[0]).toContain(`with ${flag}.`);
    expect(check.findings[0]).toContain(
      "the training run gets no environment, only the app folder",
    );
  });
});

describe("AotTrainingRuns refuses a training run that mounts more than the app folder", () => {
  test.each([
    ["--volume", '"--volume", "/srv/shared:/shared",'],
    ["-v", '"-v", "/srv/shared:/shared",'],
    ["--mount", '"--mount", "type=bind,source=/srv/shared,target=/shared",'],
  ])("refuses a second mount written as %s", async (_flag, args) => {
    const bad = BUILD_FILE.replace(APP_MOUNT, `${APP_MOUNT} ${args}`);
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} mounts 2 folders into the AOT training container`,
      ),
    ]);
  });

  test("refuses a training run that mounts no folder, and names the mount it needs", async () => {
    const bad = BUILD_FILE.replace(APP_MOUNT, "");
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} mounts no folder into the AOT training container`,
      ),
    ]);
    expect(check.findings[0]).toContain('"--volume", "$appMount:/app"');
  });

  test("refuses a training run whose one mount is not the app folder", async () => {
    const bad = BUILD_FILE.replace(
      APP_MOUNT,
      '"--volume", "/srv/shared:/app",',
    );
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} mounts "/srv/shared:/app" into the AOT training container`,
      ),
    ]);
  });
});

describe("AotTrainingRuns refuses a short flag with its value attached", () => {
  test("refuses an environment value attached to -e", async () => {
    const check = await checkOf({
      [APP]: buildFileWith('"-eKORE_MODE=prod",'),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} passes an environment value`),
    ]);
    expect(check.findings[0]).toContain("with -e.");
  });

  test("refuses a second mount attached to -v", async () => {
    const bad = BUILD_FILE.replace(
      APP_MOUNT,
      `${APP_MOUNT} "-v/srv/shared:/shared",`,
    );
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} mounts 2 folders into the AOT training container`,
      ),
    ]);
  });

  test("refuses an environment value after a combined short flag that ends in e", async () => {
    const check = await checkOf({
      [APP]: buildFileWith('"-ie", "KORE_MODE=prod",'),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} passes an environment value`),
    ]);
    expect(check.findings[0]).toContain("with -e.");
  });

  test("refuses a second mount after a combined short flag that ends in v", async () => {
    const bad = BUILD_FILE.replace(
      APP_MOUNT,
      `${APP_MOUNT} "-itv", "/srv/shared:/shared",`,
    );
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} mounts 2 folders into the AOT training container`,
      ),
    ]);
  });
});

describe("AotTrainingRuns reads flags only from the docker run options", () => {
  test("passes JVM flags in the java arguments that start with -e or -v", async () => {
    const jvm = BUILD_FILE.replace(
      '"-cp", classPath,',
      '"-ea", "-enableassertions", "-verbose:gc", "-version", "-cp", classPath,',
    );
    const check = await checkOf({ [APP]: jvm });
    expect(check.checked).toEqual([APP]);
    expect(check.findings).toEqual([]);
  });
});

describe("AotTrainingRuns refuses a docker run argument that is not a string literal", () => {
  test("refuses a spread of a list into the docker run arguments, which hides what it adds", async () => {
    const check = await checkOf({
      [APP]: buildFileWith("*trainingEnv,"),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} passes *trainingEnv as a docker run argument, which is not a string literal`,
      ),
    ]);
    expect(check.findings[0]).toContain(
      "Write each docker run argument as a string literal",
    );
  });

  test("refuses an appended list in the docker run arguments", async () => {
    const bad = BUILD_FILE.replace(APP_MOUNT, `${APP_MOUNT} + envArgs`);
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          `${APP} passes envArgs as a docker run argument`,
        ),
      ]),
    );
  });

  test("passes a docker run whose arguments are all string literals and the image", async () => {
    const check = await checkOf({ [APP]: BUILD_FILE });
    expect(check.findings).toEqual([]);
  });
});

describe("AotTrainingRuns refuses a Kotlin template in the docker run arguments", () => {
  test("refuses a template that can expand to a flag", async () => {
    const check = await checkOf({
      [APP]: buildFileWith('"$trainingEnv",'),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} passes $trainingEnv as a docker run argument, which is a Kotlin template`,
      ),
    ]);
  });

  test("refuses a template that can expand to a mount", async () => {
    const check = await checkOf({
      [APP]: buildFileWith('"${extraMount}",'),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(
        `${APP} passes \${extraMount} as a docker run argument`,
      ),
    ]);
  });
});

describe("AotTrainingRuns reads every docker run argument before the image", () => {
  test("refuses an environment value that follows an entrypoint named java", async () => {
    const check = await checkOf({
      [APP]: buildFileWith(
        '"--entrypoint", "java", "--env", "KORE_MODE=prod",',
      ),
    });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} passes an environment value`),
    ]);
    expect(check.findings[0]).toContain("with --env.");
  });

  test("refuses a docker run that names no image argument graalvmBase", async () => {
    const check = await checkOf({
      [APP]: BUILD_FILE.replace("graalvmBase,", ""),
    });
    expect(check.findings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${APP} names no image argument graalvmBase`),
      ]),
    );
  });
});

describe("AotTrainingRuns refuses an appMount that is not the app folder", () => {
  test("refuses appMount set to a folder other than the app folder", async () => {
    const bad = BUILD_FILE.replace(
      APP_FOLDER_DECLARATION,
      "val appMount = rootDir",
    );
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} sets appMount to rootDir.`),
    ]);
  });

  test("refuses a build file that declares appMount twice", async () => {
    const bad = `${APP_FOLDER_DECLARATION}\n${BUILD_FILE}`;
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} declares appMount 2 times`),
    ]);
  });

  test("refuses a build file that declares no appMount", async () => {
    const bad = BUILD_FILE.replace(APP_FOLDER_DECLARATION, "");
    const check = await checkOf({ [APP]: bad });
    expect(check.findings).toEqual([
      expect.stringContaining(`${APP} declares appMount 0 times`),
    ]);
  });
});

describe("AotTrainingRuns finds the build files that set AOTCacheOutput, with no change to the rule", () => {
  test("ignores a build file that sets no AOTCacheOutput, even when it passes an environment value", async () => {
    const other = BUILD_FILE.replace(
      "-XX:AOTCacheOutput=/app/aot/app.aot",
      "-Xmx1g",
    ).replace(USER, `${USER} "--env", "KORE_MODE=prod",`);
    const check = await checkOf({ "apps/other/build.gradle.kts": other });
    expect(check.checked).toEqual([]);
    expect(check.findings).toEqual([]);
  });

  test("checks a new application's training run with no change to the rule", async () => {
    const newApp = "apps/new-app/build.gradle.kts";
    const check = await checkOf({
      [APP]: BUILD_FILE,
      [newApp]: buildFileWith('"--env", "KORE_MODE=prod",'),
    });
    expect(check.checked).toEqual([APP, newApp]);
    expect(check.findings).toEqual([expect.stringContaining(newApp)]);
  });
});
