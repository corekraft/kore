import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { reasonOf } from "./preflight-message.js";
import { hostAppliedProblems } from "./preflight-host-applied.js";

vi.mock("node:fs/promises");
vi.mock("./preflight-message.js");

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const FILE = "/etc/kore-host-update/applied";
const FIX =
  "run `mise run vps-apply` as `infra/hosts/vps/README.md` shows, from a clean checkout of a pushed commit of main";
const repository: Repository = fakeRepository({}, "/repo");

beforeEach(() => {
  vi.mocked(readFile).mockResolvedValue(`${COMMIT}\n`);
  vi.mocked(reasonOf).mockReturnValue("REASON");
});

test("a file holding the applied commit, with no host change since it, is no problem", async () => {
  const { runner } = fakeRunner(() => "");
  expect(await hostAppliedProblems(repository, runner, FILE)).toEqual([]);
});

test("the git diff runs in the repository root, limited to the host layer, from the commit the file holds", async () => {
  vi.mocked(readFile).mockResolvedValue(`  ${COMMIT}  \n`);
  const { runner, run } = fakeRunner(() => "");
  await hostAppliedProblems(repository, runner, FILE);
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith(
    "git",
    ["diff", "--name-only", COMMIT, "HEAD", "--", "infra/hosts"],
    { cwd: "/repo", capture: true },
  );
});

test("the file at the default path is read when no file is named", async () => {
  const { runner } = fakeRunner(() => "");
  await hostAppliedProblems(repository, runner);
  expect(readFile).toHaveBeenCalledWith(
    "/etc/kore-host-update/applied",
    "utf8",
  );
});

test("a file that cannot be read is named as a host layer problem, with the reason and the fix", async () => {
  vi.mocked(readFile).mockRejectedValue(new Error("ENOENT: no such file"));
  const { runner, run } = fakeRunner(() => "");
  const [problem] = await hostAppliedProblems(repository, runner, FILE);
  expect(problem?.name).toBe("host layer");
  expect(problem?.problem).toContain(FILE);
  expect(problem?.problem).toContain("REASON");
  expect(problem?.fix).toBe(FIX);
  expect(run).not.toHaveBeenCalled();
});

test.each([
  ["text shorter than forty characters", "0123456789abcdef"],
  ["uppercase hex", COMMIT.toUpperCase()],
  ["a non-hex character", `${COMMIT.slice(0, 39)}g`],
])(
  "a file holding %s is refused, and no git command starts",
  async (_, text) => {
    vi.mocked(readFile).mockResolvedValue(text);
    const { runner, run } = fakeRunner(() => "");
    const [problem] = await hostAppliedProblems(repository, runner, FILE);
    expect(problem?.name).toBe("host layer");
    expect(problem?.problem).toContain(FILE);
    expect(problem?.fix).toBe(FIX);
    expect(run).not.toHaveBeenCalled();
  },
);

test("a git diff that does not succeed is named as a host layer problem, with the reason", async () => {
  const runner: Runner = {
    run: vi.fn(async () => {
      throw new Error("fatal: bad revision");
    }),
  };
  const [problem] = await hostAppliedProblems(repository, runner, FILE);
  expect(problem?.name).toBe("host layer");
  expect(problem?.problem).toContain("REASON");
  expect(problem?.fix).toBe(FIX);
});

test("a host change since the applied commit is named, with each changed path", async () => {
  const { runner } = fakeRunner(
    () => "infra/hosts/vps/site.yaml\ninfra/hosts/vps/roles/docker.yml\n",
  );
  const [problem] = await hostAppliedProblems(repository, runner, FILE);
  expect(problem?.name).toBe("host layer");
  expect(problem?.problem).toContain(COMMIT);
  expect(problem?.problem).toContain("infra/hosts/vps/site.yaml");
  expect(problem?.problem).toContain("infra/hosts/vps/roles/docker.yml");
  expect(problem?.fix).toBe(FIX);
});
