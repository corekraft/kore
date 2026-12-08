import { resolve } from "node:path";
import type { Repository } from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import {
  k3dImageImportArgs,
  localDockerBuildArgs,
  newRunTag,
} from "./local-image-args.js";
import { requireK3d } from "./local-publish.js";

const requiredJavaMajor = 25;
const javaFix = "mise exec java@temurin-25.0.2+10.0.LTS -- <command>";
const servicePattern = /^[a-z0-9-]+$/;
const commitPattern = /^[0-9a-f]{40}$/;

export interface AppImageBuildOptions {
  repository: Repository;
  runner: Runner;
  service: string;
  source: string;
  commit: string;
  env: NodeJS.ProcessEnv;
}

export interface AppImageTags {
  frontend: string;
  bff: string;
}

function refuse(problem: string, fix: string): Error {
  return new Error(`${problem}; ${fix}`);
}

function checkInputs(service: string, commit: string): void {
  if (!servicePattern.test(service)) {
    throw refuse(
      `has an invalid service name ${service}; a service name must match [a-z0-9-]+`,
      "rename the service to match, then run again",
    );
  }
  if (!commitPattern.test(commit)) {
    throw refuse(
      `commit ${commit} is not 40 lowercase hex characters (a tag or a short commit is refused)`,
      "pass the full 40-character commit, then run again",
    );
  }
}

function checkNodeCount(clusterName: string, nodes: number): void {
  if (nodes > 1) {
    throw refuse(
      `k3d cluster ${clusterName} has ${nodes} nodes, and an app image is imported on server-0 only`,
      "set environment.k3d.servers to 1 and environment.k3d.agents to 0, recreate the cluster with `kore local down --prune` then `kore local up`, then run again",
    );
  }
}

async function git(
  runner: Runner,
  source: string,
  args: string[],
): Promise<string> {
  const result = await runner.run("git", ["-C", source, ...args]);
  return result.stdout;
}

async function checkOrigin(
  runner: Runner,
  source: string,
  service: string,
): Promise<void> {
  let origin: string;
  try {
    origin = (
      await git(runner, source, ["remote", "get-url", "origin"])
    ).trim();
  } catch (error) {
    if (!exitedWith(error, 2)) {
      throw error;
    }
    throw refuse(
      `source ${source} has no origin remote, so it is not a checkout of corekraft/${service}`,
      `clone corekraft/${service} into ${source}, then run again`,
    );
  }
  const accepted = [
    `https://github.com/corekraft/${service}`,
    `https://github.com/corekraft/${service}.git`,
    `git@github.com:corekraft/${service}`,
    `git@github.com:corekraft/${service}.git`,
  ];
  if (!accepted.includes(origin)) {
    throw refuse(
      `source ${source} origin is not corekraft/${service}`,
      `clone corekraft/${service} into ${source}, then run again`,
    );
  }
}

async function checkCheckout(
  runner: Runner,
  source: string,
  commit: string,
): Promise<void> {
  if ((await git(runner, source, ["status", "--porcelain"])).trim() !== "") {
    throw refuse(
      `source ${source} has a dirty tree`,
      "commit or remove its changes, then run again",
    );
  }
  const head = (await git(runner, source, ["rev-parse", "HEAD"])).trim();
  if (head !== commit) {
    throw refuse(
      `source ${source} HEAD is not the named commit ${commit}`,
      `check out ${commit} in ${source}, then run again`,
    );
  }
}

function exitedWith(error: unknown, code: number): boolean {
  return (
    error instanceof CommandError &&
    !(error instanceof CommandTimeoutError) &&
    error.result.code === code
  );
}

async function checkOnMain(
  runner: Runner,
  source: string,
  service: string,
  commit: string,
): Promise<void> {
  await git(runner, source, ["fetch", "origin", "main"]);
  try {
    await git(runner, source, [
      "merge-base",
      "--is-ancestor",
      commit,
      "FETCH_HEAD",
    ]);
  } catch (error) {
    if (!exitedWith(error, 1)) {
      throw error;
    }
    throw refuse(
      `commit ${commit} is not on main of corekraft/${service}`,
      "build a commit that main of the app contains, then run again",
    );
  }
}

function javaMajorVersion(output: string): number | undefined {
  const major = /version "(\d+)/.exec(output)?.[1];
  return major === undefined ? undefined : Number(major);
}

function javaUnavailable(error: unknown): boolean {
  if (error instanceof CommandTimeoutError) {
    return false;
  }
  return (
    error instanceof CommandError ||
    (error instanceof Error && "code" in error && error.code === "ENOENT")
  );
}

async function javaVersionOutput(
  runner: Runner,
  java: string,
): Promise<string | undefined> {
  try {
    const result = await runner.run(java, ["-version"]);
    return `${result.stdout}\n${result.stderr}`;
  } catch (error) {
    if (javaUnavailable(error)) {
      return undefined;
    }
    throw error;
  }
}

async function checkJava(
  runner: Runner,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const java = env["JAVA_HOME"] ? `${env["JAVA_HOME"]}/bin/java` : "java";
  const output = await javaVersionOutput(runner, java);
  const major = output === undefined ? undefined : javaMajorVersion(output);
  if (major !== requiredJavaMajor) {
    const found =
      output === undefined
        ? `${java} did not run`
        : `${java} reports Java ${major ?? "no version"}`;
    throw refuse(
      `${found}, and the app build needs Java ${requiredJavaMajor}`,
      `run kore images build under ${javaFix}, then run again`,
    );
  }
}

export async function buildAppImages({
  repository,
  runner,
  service,
  source: requestedSource,
  commit,
  env,
}: AppImageBuildOptions): Promise<AppImageTags> {
  checkInputs(service, commit);
  const source = resolve(requestedSource);
  const cluster = requireK3d(repository);
  checkNodeCount(
    cluster.clusterName,
    (cluster.servers ?? 1) + (cluster.agents ?? 0),
  );
  await checkOrigin(runner, source, service);
  await checkCheckout(runner, source, commit);
  await checkOnMain(runner, source, service, commit);
  await checkJava(runner, env);

  const runTag = newRunTag();
  const frontend = `kore-local/${service}-frontend:${runTag}`;
  const bff = `kore-local/${service}-bff:${runTag}`;

  await runner.run(
    "docker",
    localDockerBuildArgs(`${source}/frontend`, frontend),
    { capture: false },
  );
  await runner.run(
    `${source}/bff/gradlew`,
    ["--no-daemon", "jibDockerBuild", `--image=${bff}`],
    { cwd: `${source}/bff`, capture: false },
  );
  await runner.run("k3d", k3dImageImportArgs(cluster.clusterName, frontend), {
    capture: false,
  });
  await runner.run("k3d", k3dImageImportArgs(cluster.clusterName, bff), {
    capture: false,
  });

  return { frontend, bff };
}
