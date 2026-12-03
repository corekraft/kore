import { vi, type Mock } from "vitest";
import type {
  Clock,
  CliDeps,
  CommandContext,
  FileSystem,
  IdSource,
  Runner,
} from "../runtime/index.js";
import { GitHubRulesets } from "./github.js";
import {
  candidateName,
  parseDeclared,
  planCandidate,
  planMain,
  ruleName,
  stage,
  typesOf,
  type CandidatePlan,
  type MainPlan,
} from "./declared.js";
import { modeOf, readInventory, type Inventory } from "../guardrail/index.js";
import { withLock } from "./lock.js";
import { destination } from "./support.js";
import { declaredFields, weakenings } from "./weaken.js";

export const ROOT = "/repo";
export const REPO = "corekraft/kore";
export const NOW = "2026-03-04T05:06:07.000Z";

export interface FakeRunner {
  run: Mock<Runner["run"]>;
}

export function fakeRunner(): FakeRunner {
  return { run: vi.fn<Runner["run"]>() };
}

export interface FakeFileSystem {
  readLines: Mock<FileSystem["readLines"]>;
  readFile: Mock<FileSystem["readFile"]>;
  writeFile: Mock<FileSystem["writeFile"]>;
  createFile: Mock<FileSystem["createFile"]>;
  appendFile: Mock<FileSystem["appendFile"]>;
  exists: Mock<FileSystem["exists"]>;
  readdir: Mock<FileSystem["readdir"]>;
  remove: Mock<FileSystem["remove"]>;
  readlink: Mock<FileSystem["readlink"]>;
  mtimeMs: Mock<FileSystem["mtimeMs"]>;
  isDirectory: Mock<FileSystem["isDirectory"]>;
  readHead: Mock<FileSystem["readHead"]>;
  readFrom: Mock<FileSystem["readFrom"]>;
  hasGlobMatch: Mock<FileSystem["hasGlobMatch"]>;
}

export function fakeFileSystem(): FakeFileSystem {
  return {
    readLines: vi.fn<FileSystem["readLines"]>(),
    readFile: vi.fn<FileSystem["readFile"]>(),
    writeFile: vi.fn<FileSystem["writeFile"]>(),
    createFile: vi.fn<FileSystem["createFile"]>(),
    appendFile: vi.fn<FileSystem["appendFile"]>(),
    exists: vi.fn<FileSystem["exists"]>(),
    readdir: vi.fn<FileSystem["readdir"]>(),
    remove: vi.fn<FileSystem["remove"]>(),
    readlink: vi.fn<FileSystem["readlink"]>(),
    mtimeMs: vi.fn<FileSystem["mtimeMs"]>(),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(),
    readHead: vi.fn<FileSystem["readHead"]>(),
    readFrom: vi.fn<FileSystem["readFrom"]>(),
    hasGlobMatch: vi.fn<FileSystem["hasGlobMatch"]>(),
  };
}

export interface FakeDeps extends CliDeps {
  runner: FakeRunner;
  fs: FakeFileSystem;
  clock: { now: Mock<Clock["now"]>; sleep: Mock<Clock["sleep"]> };
  root: Mock<CliDeps["root"]>;
  stdin: Mock<CliDeps["stdin"]>;
  stdout: Mock<CliDeps["stdout"]>;
  stderr: Mock<CliDeps["stderr"]>;
}

export function fakeDeps(): FakeDeps {
  const ids: IdSource = { next: vi.fn<IdSource["next"]>(() => "id-1") };
  return {
    runner: fakeRunner(),
    clock: {
      now: vi.fn<Clock["now"]>(() => new Date(NOW)),
      sleep: vi.fn<Clock["sleep"]>(),
    },
    fs: fakeFileSystem(),
    root: vi.fn<CliDeps["root"]>(() => Promise.resolve(ROOT)),
    ids,
    env: {},
    cwd: "/work/tree",
    stdin: vi.fn<CliDeps["stdin"]>(() => Promise.resolve("")),
    stdout: vi.fn<CliDeps["stdout"]>(),
    stderr: vi.fn<CliDeps["stderr"]>(),
  };
}

export function fakeContext(
  options: Record<string, string | boolean> = {},
  deps: CliDeps = fakeDeps(),
  json = false,
): CommandContext {
  return { json, options, deps };
}

export interface FakeGitHub {
  find: Mock<GitHubRulesets["find"]>;
  save: Mock<GitHubRulesets["save"]>;
  suites: Mock<GitHubRulesets["suites"]>;
  suite: Mock<GitHubRulesets["suite"]>;
}

export function fakeGitHub(): FakeGitHub {
  return {
    find: vi.fn<GitHubRulesets["find"]>(),
    save: vi.fn<GitHubRulesets["save"]>(),
    suites: vi.fn<GitHubRulesets["suites"]>(),
    suite: vi.fn<GitHubRulesets["suite"]>(),
  };
}

export const asGitHub = (fake: FakeGitHub): GitHubRulesets =>
  fake as unknown as GitHubRulesets;

export const candidatePlan = (
  overrides: Partial<CandidatePlan> = {},
): CandidatePlan => ({
  name: "main-candidate",
  action: "none",
  enforcement: "evaluate",
  rules: [],
  body: {},
  ...overrides,
});

export const inventoryOf = (...rules: string[]) =>
  ({
    guardrails: rules.map((rule) => ({ rule, mode: "enforce" })),
  }) as unknown as Inventory;

export const mainPlan = (overrides: Partial<MainPlan> = {}): MainPlan => ({
  action: "none",
  enforcement: "active",
  added: [],
  removed: [],
  weakened: [],
  pending: [],
  changed: [],
  body: {},
  ...overrides,
});

export function armSync(): { deps: FakeDeps; github: FakeGitHub } {
  const deps = fakeDeps();
  const github = fakeGitHub();
  vi.mocked(parseDeclared).mockReturnValue({ name: "main", rules: [] });
  vi.mocked(readInventory).mockResolvedValue(
    inventoryOf("main-ruleset-deletion"),
  );
  vi.mocked(modeOf).mockReturnValue("enforce");
  vi.mocked(typesOf).mockReturnValue(["deletion"]);
  vi.mocked(ruleName).mockImplementation(
    (target, type) => `${target}-ruleset-${type}`,
  );
  vi.mocked(candidateName).mockReturnValue("main-candidate");
  vi.mocked(destination).mockReturnValue({ repo: REPO, target: "main" });
  vi.mocked(stage).mockReturnValue({ main: [], candidate: [], pending: [] });
  vi.mocked(planMain).mockReturnValue(mainPlan());
  vi.mocked(planCandidate).mockReturnValue(candidatePlan());
  vi.mocked(declaredFields).mockReturnValue({});
  vi.mocked(weakenings).mockReturnValue({ removed: [], weaker: [] });
  vi.mocked(withLock).mockImplementation((_deps, _repo, action) => action());
  vi.mocked(GitHubRulesets).mockImplementation(function () {
    return asGitHub(github);
  });
  github.find.mockResolvedValue(undefined);
  github.save.mockResolvedValue(undefined);
  return { deps, github };
}
