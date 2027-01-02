import { join } from "node:path";
import type { Runner } from "../runtime/index.js";

const jibCache = "apps/lanes/build/jib-cache";
const builtDirectory = "apps/lanes/build/image/app";
const imageJar = "/app/app.jar";
const builtJar = "/built/app.jar";

export async function buildImage(
  runner: Runner,
  root: string,
  tag: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  await clearJibCache(runner, root);
  await runner.run(
    "./gradlew",
    ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${tag}`],
    { cwd: join(root, "apps/lanes"), env, timeoutMs: 30 * 60_000 },
  );
}

async function clearJibCache(runner: Runner, root: string): Promise<void> {
  await runner.run("rm", ["-rf", join(root, jibCache)]);
}

export async function checkImageJar(
  runner: Runner,
  root: string,
  image: string,
): Promise<void> {
  const { stdout } = await runner.run("docker", [
    "run",
    "--rm",
    "--entrypoint",
    "sha256sum",
    "-v",
    `${join(root, builtDirectory)}:/built:ro`,
    image,
    imageJar,
    builtJar,
  ]);
  const hashes = hashesByPath(stdout);
  const inImage = hashOf(hashes, imageJar, `${imageJar} in ${image}`);
  const inBuild = hashOf(hashes, builtJar, `${builtDirectory}/app.jar`);
  if (inImage !== inBuild) {
    throw new Error(
      `The image's ${imageJar} differs from ${builtDirectory}/app.jar: the image has sha256 ${inImage}, the build has sha256 ${inBuild}. Jib packed a jar other than the one the build made. Remove apps/lanes/build (the image, extra and jib-cache folders), then run the command again.`,
    );
  }
}

function hashesByPath(stdout: string): Map<string, string> {
  const hashes = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    const match = /^([0-9a-f]{64})\s+(\S+)$/.exec(line.trim());
    if (match !== null) {
      hashes.set(match[2] ?? "", match[1] ?? "");
    }
  }
  return hashes;
}

function hashOf(
  hashes: Map<string, string>,
  path: string,
  described: string,
): string {
  const hash = hashes.get(path);
  if (hash === undefined) {
    throw new Error(
      `sha256sum printed no hash for ${described}. Check that the jar exists.`,
    );
  }
  return hash;
}
