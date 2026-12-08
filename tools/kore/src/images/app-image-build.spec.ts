import { resolve } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, CommandTimeoutError } from "../runtime/index.js";

import { localDockerBuildArgs } from "./local-image-args.js";
import { requireK3d } from "./local-publish.js";
import {
  bffTag,
  build,
  commit,
  fakeRunner,
  frontendTag,
  gradlew,
  healthyReplies,
  javaCommand,
  k3dSettings,
  lines,
  resetMocks,
  source,
  startedBuildTool,
} from "./app-image-build.fixtures.js";

vi.mock("./local-image-args.js");
vi.mock("./local-publish.js");

function gitFailure(code: number): CommandError {
  return new CommandError("git", ["merge-base", "--is-ancestor"], {
    stdout: "",
    stderr: "not an ancestor",
    code,
  });
}

beforeEach(resetMocks);

test("a repository that is not a k3d environment is refused before any process starts", async () => {
  vi.mocked(requireK3d).mockImplementation(() => {
    throw new Error("provider local is not a local provider");
  });
  const { runner, calls } = fakeRunner(healthyReplies());

  await expect(build(runner)).rejects.toThrow("is not a local provider");
  expect(calls).toEqual([]);
});

test("a k3d cluster with more than one node is refused before git or any build tool runs", async () => {
  vi.mocked(requireK3d).mockReturnValue(k3dSettings(1, 1));
  const { runner, calls } = fakeRunner(healthyReplies());

  await expect(build(runner)).rejects.toThrow("has 2 nodes");
  await expect(build(runner)).rejects.toThrow(
    "set environment.k3d.servers to 1 and environment.k3d.agents to 0, recreate the cluster with `kore local down --prune` then `kore local up`, then run again",
  );
  expect(calls).toEqual([]);
});

test("a source whose origin is not corekraft/<service> is refused, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: {
      stdout: "https://github.com/corekraft/other.git\n",
      stderr: "",
      code: 0,
    },
  });

  await expect(build(runner)).rejects.toThrow(
    "origin is not corekraft/undercurrent",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a source with no origin remote is refused as not a checkout of the service, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: new CommandError(
      "git",
      ["-C", source, "remote", "get-url", "origin"],
      { stdout: "", stderr: "No such remote 'origin'", code: 2 },
    ),
  });

  await expect(build(runner)).rejects.toThrow(
    "has no origin remote, so it is not a checkout of corekraft/undercurrent",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a failure to read the origin that is not a failing git command is rethrown unchanged", async () => {
  const unexpected = new Error("EACCES: permission denied");
  const { runner } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: unexpected,
  });

  await expect(build(runner)).rejects.toBe(unexpected);
});

test("a git fatal error while reading the origin, such as an unsafe repository, is rethrown and not reported as a missing remote", async () => {
  const fatal = new CommandError(
    "git",
    ["-C", source, "remote", "get-url", "origin"],
    { stdout: "", stderr: "fatal: unsafe repository", code: 128 },
  );
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: fatal,
  });

  await expect(build(runner)).rejects.toBe(fatal);
  expect(startedBuildTool(calls)).toBe(false);
});

test("a timeout while reading the origin is rethrown and not reported as a missing remote", async () => {
  const timedOut = new CommandTimeoutError(
    "git",
    ["-C", source, "remote", "get-url", "origin"],
    { stdout: "", stderr: "", code: 2 },
    1000,
    false,
  );
  const { runner } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: timedOut,
  });

  await expect(build(runner)).rejects.toBe(timedOut);
});

test("a dirty tree is refused, and no docker process starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} status --porcelain`]: {
      stdout: " M frontend/src/app.ts\n",
      stderr: "",
      code: 0,
    },
  });

  await expect(build(runner)).rejects.toThrow("has a dirty tree");
  expect(startedBuildTool(calls)).toBe(false);
});

test("a checkout whose HEAD is not the named commit is refused, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} rev-parse HEAD`]: {
      stdout: `${"c".repeat(40)}\n`,
      stderr: "",
      code: 0,
    },
  });

  await expect(build(runner)).rejects.toThrow("HEAD is not the named commit");
  expect(startedBuildTool(calls)).toBe(false);
});

test("a commit that is not on the app's main is refused after main is fetched, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]:
      gitFailure(1),
  });

  await expect(build(runner)).rejects.toThrow("is not on main");
  expect(lines(calls)).toContain(`git -C ${source} fetch origin main`);
  expect(startedBuildTool(calls)).toBe(false);
});

test("a git fatal error while asking whether the commit is on main is rethrown, not reported as not on main", async () => {
  const fatal = gitFailure(128);
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]: fatal,
  });

  await expect(build(runner)).rejects.toBe(fatal);
  expect(startedBuildTool(calls)).toBe(false);
});

test("a timeout while asking whether the commit is on main is rethrown, not reported as not on main", async () => {
  const timedOut = new CommandTimeoutError(
    "git",
    ["merge-base", "--is-ancestor"],
    { stdout: "", stderr: "", code: 124 },
    1000,
    false,
  );
  const { runner } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]:
      timedOut,
  });

  await expect(build(runner)).rejects.toBe(timedOut);
});

test("a failure while asking whether the commit is on main that is not a failing git command is rethrown unchanged", async () => {
  const unexpected = new Error("EMFILE: too many open files");
  const { runner } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]:
      unexpected,
  });

  await expect(build(runner)).rejects.toBe(unexpected);
});

test("a relative source is run from its absolute path, so the Gradle wrapper is not resolved twice", async () => {
  const relative = "checkouts/undercurrent";
  const absolute = resolve(relative);
  const { runner, calls } = fakeRunner(healthyReplies(absolute));

  await build(runner, { source: relative });

  expect(lines(calls)).toContain(
    `${absolute}/bff/gradlew --no-daemon jibDockerBuild --image=${bffTag}`,
  );
  expect(
    calls.find(({ command }) => command === `${absolute}/bff/gradlew`)?.options,
  ).toEqual({ cwd: `${absolute}/bff`, capture: false });
  expect(lines(calls)).toContain(`git -C ${absolute} remote get-url origin`);
});

test("the frontend is built from its own Dockerfile, the BFF through the app's Gradle wrapper, and each is imported into the cluster", async () => {
  const { runner, calls } = fakeRunner(healthyReplies());

  const tags = await build(runner);

  expect(localDockerBuildArgs).toHaveBeenCalledWith(
    `${source}/frontend`,
    frontendTag,
  );
  expect(lines(calls)).toEqual([
    `git -C ${source} remote get-url origin`,
    `git -C ${source} status --porcelain`,
    `git -C ${source} rev-parse HEAD`,
    `git -C ${source} fetch origin main`,
    `git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`,
    javaCommand,
    `docker build --path ${source}/frontend --tag ${frontendTag}`,
    `${gradlew} --no-daemon jibDockerBuild --image=${bffTag}`,
    `k3d image import ${frontendTag} --cluster kore-local`,
    `k3d image import ${bffTag} --cluster kore-local`,
  ]);
  expect(calls[7]?.options).toEqual({ cwd: `${source}/bff`, capture: false });
  expect(tags).toEqual({ frontend: frontendTag, bff: bffTag });
});

test("a service name that is not lowercase letters, digits and hyphens is refused before any process starts", async () => {
  const { runner, calls } = fakeRunner(healthyReplies());

  await expect(build(runner, { service: "Under_current" })).rejects.toThrow(
    "service name must match [a-z0-9-]+",
  );
  expect(calls).toEqual([]);
});

test("a commit that is not 40 lowercase hex characters, such as a short one, is refused before any process starts", async () => {
  const { runner, calls } = fakeRunner(healthyReplies());

  await expect(build(runner, { commit: "abc1234" })).rejects.toThrow(
    "a short commit is refused",
  );
  expect(calls).toEqual([]);
});
