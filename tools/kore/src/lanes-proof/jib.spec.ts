import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { buildImage, checkImageJar } from "./jib.js";

const root = "/work/kore";
const image = "kore-lanes-proof:3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const builtHash = "a".repeat(64);
const otherHash = "b".repeat(64);

function runnerSaying(stdout: string) {
  const calls: string[] = [];
  const run = async (
    command: string,
    args: readonly string[],
  ): Promise<RunResult> => {
    calls.push([command, ...args].join(" "));
    return { stdout, stderr: "", code: 0 };
  };
  return { runner: { run: vi.fn(run) } as Runner, calls };
}

const hashes = (imageHash: string, buildHash: string) =>
  `${imageHash}  /app/app.jar\n${buildHash}  /built/app.jar\n`;

test("buildImage removes the Jib cache of the Lanes build, then builds the image under the tag", async () => {
  const { runner, calls } = runnerSaying("");
  await buildImage(runner, root, image, { LANES_IMAGE: image });
  expect(calls).toEqual([
    `rm -rf ${root}/apps/lanes/build/jib-cache`,
    `./gradlew --no-daemon jibDockerBuild -Djib.to.image=${image}`,
  ]);
});

test("checkImageJar accepts an image whose /app/app.jar has the sha256 of the built jar", async () => {
  const { runner, calls } = runnerSaying(hashes(builtHash, builtHash));
  await expect(checkImageJar(runner, root, image)).resolves.toBeUndefined();
  expect(calls).toEqual([
    `docker run --rm --entrypoint sha256sum -v ${root}/apps/lanes/build/image/app:/built:ro ${image} /app/app.jar /built/app.jar`,
  ]);
});

test("checkImageJar refuses an image whose /app/app.jar differs from the built jar, and names both hashes and the Jib cache", async () => {
  const { runner } = runnerSaying(hashes(otherHash, builtHash));
  await expect(checkImageJar(runner, root, image)).rejects.toThrow(
    `The image's /app/app.jar differs from apps/lanes/build/image/app/app.jar: the image has sha256 ${otherHash}, the build has sha256 ${builtHash}. Jib packed a jar other than the one the build made. Remove apps/lanes/build (the image, extra and jib-cache folders), then run the command again.`,
  );
});

test("checkImageJar names the file when sha256sum prints no hash for it", async () => {
  const { runner } = runnerSaying(`${builtHash}  /app/app.jar\n`);
  await expect(checkImageJar(runner, root, image)).rejects.toThrow(
    "sha256sum printed no hash for apps/lanes/build/image/app/app.jar. Check that the jar exists.",
  );
});
