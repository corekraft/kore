import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import {
  CommandError,
  type Runner,
  type RunOptions,
  type RunResult,
} from "../runtime/index.js";
import {
  k3dImageImportArgs,
  localDockerBuildArgs,
  newRunTag,
} from "./local-image-args.js";
import { requireK3d } from "./local-publish.js";
import { buildAppImages } from "./app-image-build.js";

vi.mock("./local-image-args.js");
vi.mock("./local-publish.js");

const source = "/src/undercurrent";
const commit = "a".repeat(40);
const runTag = "kore-local-test";
const frontendTag = `kore-local/undercurrent-frontend:${runTag}`;
const bffTag = `kore-local/undercurrent-bff:${runTag}`;
const javaCommand = "java -version";
const javaTwentyFive = 'openjdk version "25.0.2" 2025-01-21';
const origin = "https://github.com/corekraft/undercurrent.git";
const gradlew = `${source}/bff/gradlew`;

type Reply = RunResult | Error;

interface Call {
  command: string;
  args: readonly string[];
  options: RunOptions | undefined;
}

interface FakeRunner {
  runner: Runner;
  calls: Call[];
}

function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function gitFailure(): Error {
  return new CommandError("git", ["merge-base", "--is-ancestor"], {
    stdout: "",
    stderr: "not an ancestor",
    code: 1,
  });
}

function healthyReplies(): Record<string, Reply> {
  return {
    [`git -C ${source} remote get-url origin`]: ok(`${origin}\n`),
    [`git -C ${source} status --porcelain`]: ok(""),
    [`git -C ${source} rev-parse HEAD`]: ok(`${commit}\n`),
    [`git -C ${source} fetch origin main`]: ok(""),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]: ok(""),
    [javaCommand]: { stdout: "", stderr: `${javaTwentyFive}\n`, code: 0 },
  };
}

function fakeRunner(replies: Record<string, Reply>): FakeRunner {
  const calls: Call[] = [];
  const runner: Runner = {
    run: async (command, args, options) => {
      calls.push({ command, args, options });
      const reply = replies[[command, ...args].join(" ")] ?? ok();
      if (reply instanceof Error) {
        throw reply;
      }
      return reply;
    },
  };
  return { runner, calls };
}

function lines(calls: Call[]): string[] {
  return calls.map(({ command, args }) => [command, ...args].join(" "));
}

function startedBuildTool(calls: Call[]): boolean {
  return calls.some(
    ({ command }) =>
      command === "docker" || command === "k3d" || command === gradlew,
  );
}

const repository = {} as Repository;

function k3dSettings(servers: number, agents: number) {
  return {
    clusterName: "kore-local",
    serviceCidr: "10.43.0.0/16",
    ports: [],
    servers,
    agents,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireK3d).mockReturnValue(k3dSettings(1, 0));
  vi.mocked(newRunTag).mockReturnValue(runTag);
  vi.mocked(localDockerBuildArgs).mockImplementation((path, tag) => [
    "build",
    "--path",
    path,
    "--tag",
    tag,
  ]);
  vi.mocked(k3dImageImportArgs).mockImplementation((cluster, tag) => [
    "image",
    "import",
    tag,
    "--cluster",
    cluster,
  ]);
});

function build(
  runner: Runner,
  overrides: {
    service?: string;
    commit?: string;
    env?: NodeJS.ProcessEnv;
  } = {},
) {
  return buildAppImages({
    repository,
    runner,
    service: overrides.service ?? "undercurrent",
    source,
    commit: overrides.commit ?? commit,
    env: overrides.env ?? {},
  });
}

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
  expect(calls).toEqual([]);
});

test("a source whose origin is not corekraft/<service> is refused, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} remote get-url origin`]: ok(
      "https://github.com/corekraft/other.git\n",
    ),
  });

  await expect(build(runner)).rejects.toThrow(
    "origin is not corekraft/undercurrent",
  );
  expect(startedBuildTool(calls)).toBe(false);
});

test("a dirty tree is refused, and no docker process starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} status --porcelain`]: ok(" M frontend/src/app.ts\n"),
  });

  await expect(build(runner)).rejects.toThrow("has a dirty tree");
  expect(startedBuildTool(calls)).toBe(false);
});

test("a checkout whose HEAD is not the named commit is refused, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} rev-parse HEAD`]: ok(`${"c".repeat(40)}\n`),
  });

  await expect(build(runner)).rejects.toThrow("HEAD is not the named commit");
  expect(startedBuildTool(calls)).toBe(false);
});

test("a commit that is not on the app's main is refused after main is fetched, and no build tool starts", async () => {
  const { runner, calls } = fakeRunner({
    ...healthyReplies(),
    [`git -C ${source} merge-base --is-ancestor ${commit} FETCH_HEAD`]:
      gitFailure(),
  });

  await expect(build(runner)).rejects.toThrow("is not on main");
  expect(lines(calls)).toContain(`git -C ${source} fetch origin main`);
  expect(startedBuildTool(calls)).toBe(false);
});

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
