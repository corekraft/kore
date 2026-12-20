import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import {
  koreBuildRefusal,
  koreSourcesRefusal,
} from "./hostname-claims-build.js";
import {
  cliBuilt,
  KORE_CLI,
  validateRefusals,
} from "./hostname-claims-validate.js";

vi.mock("./hostname-claims-build.js");

vi.mock("node:fs/promises", () => ({
  access: vi.fn(),
  mkdtemp: vi.fn(),
  readdir: vi.fn(),
  rm: vi.fn(),
}));

const ROOT = "/judge";
const SCRATCH = "/scratch/kore-claims-1";
const ORIGIN = "https://github.com/corekraft/kore.git";
const MAIN = "main-sha";
const HEAD = "head-sha";
const CLI = `${ROOT}/${KORE_CLI}`;
const GIT = "git";
const B = "infra/environments/local/services/b.json";

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const failed = (stderr: string, code = 1): RunResult => ({
  stdout: "",
  stderr,
  code,
});

interface Answers {
  main?: Record<string, RunResult>;
  merged?: Record<string, RunResult>;
  gitFails?: string;
}

function runnerFor(answers: Answers) {
  let merged = false;
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command === "git") {
      if (args[0] === "checkout" && args.includes(HEAD)) {
        merged = true;
      }
      if (args[0] === answers.gitFails) {
        return failed(`${args[0]} went wrong`, 128);
      }
      return args[0] === "remote" ? ok(`${ORIGIN}\n`) : ok();
    }
    const environment = args[args.indexOf("--environment") + 1] ?? "";
    const table = (merged ? answers.merged : answers.main) ?? {};
    return table[environment] ?? ok();
  });
  return run;
}

beforeEach(() => {
  vi.mocked(koreBuildRefusal).mockResolvedValue(undefined);
  vi.mocked(koreSourcesRefusal).mockResolvedValue(undefined);
  vi.mocked(mkdtemp).mockResolvedValue(SCRATCH);
  vi.mocked(readdir).mockResolvedValue([
    { name: "local", isDirectory: () => true },
    { name: "common", isDirectory: () => true },
  ] as never);
  vi.mocked(access).mockImplementation(async (path) => {
    if (String(path).includes("common")) {
      throw new Error("ENOENT");
    }
  });
  vi.mocked(rm).mockResolvedValue(undefined);
});

const change = (path: string, deleted = false, previousPath = path) =>
  ({ path, previousPath, deleted }) as ChangedFile;

const validate = (answers: Answers, files: ChangedFile[] = [change(B)]) =>
  validateRefusals({
    runner: { run: runnerFor(answers) },
    root: ROOT,
    mainSha: MAIN,
    headSha: HEAD,
    files,
  });

const YAML_MISSING =
  "error: Cannot read a Service record: the package yaml is not installed. Elsewhere, run npm ci in tools/kore, then run the command again.";

describe("validateRefusals fails closed when kore cannot give a verdict", () => {
  it("refuses a merge when the CLI cannot load the yaml package, naming the package", async () => {
    const refusals = await validate({
      main: { local: failed(YAML_MISSING) },
      merged: { local: failed(YAML_MISSING) },
    });
    expect(refusals).not.toEqual([]);
    expect(refusals.join("\n")).toMatch(/the package yaml is not installed/);
  });

  it("refuses a merge when kore validate exits non-zero on main as well as on the merge, naming its message", async () => {
    const message = "error: a.json: exits without a verdict";
    const refusals = await validate({
      main: { local: failed(message, 2) },
      merged: { local: failed(message, 2) },
    });
    expect(refusals).not.toEqual([]);
    expect(refusals.join("\n")).toContain("a.json: exits without a verdict");
  });
});

describe("validateRefusals reports what the merge raises, once main validates", () => {
  it("refuses a main that fails validate, naming its message, and judges no merge", async () => {
    const run = runnerFor({
      main: {
        local: failed(
          "error: infra/environments/local/services/old.json: broken\n",
        ),
      },
    });
    const refusals = await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [change(B)],
    });
    expect(refusals).toEqual([
      "main fails kore validate in environment local: infra/environments/local/services/old.json: broken. This pull request cannot pass until main validates again: fix it on main, then rerun the precheck.",
    ]);
  });

  it("reads kore's warnings as no refusal", async () => {
    const refusals = await validate({
      merged: {
        local: failed(
          "warning: alerts have no contact point\nerror: b.json: a claim\n",
        ),
      },
    });
    expect(refusals).toEqual(["b.json: a claim"]);
  });

  it("refuses nothing when the merge validates in every environment", async () => {
    expect(await validate({})).toEqual([]);
  });

  it("refuses a merge that fails validate with no message, naming the environment", async () => {
    expect(await validate({ merged: { local: failed("") } })).toEqual([
      "kore validate failed for environment local with no message: fix it on main, then rerun the precheck",
    ]);
  });

  it("validates only the environments that have an overlay", async () => {
    const run = runnerFor({});
    await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [],
    });
    const validated = run.mock.calls
      .filter(([command]) => command === "node")
      .map(([, args]) => args[args.indexOf("--environment") + 1]);
    expect([...new Set(validated)]).toEqual(["local"]);
  });
});

describe("validateRefusals builds the merge in a scratch checkout", () => {
  it("checks out the PR's changed files at its head and removes those it deleted or renamed away", async () => {
    const run = runnerFor({});
    await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [
        change(B),
        change("infra/environments/local/services/c.json", true),
        change(
          "infra/environments/local/services/new.json",
          false,
          "infra/environments/local/services/old.json",
        ),
      ],
    });
    expect(run).toHaveBeenCalledWith(
      GIT,
      ["checkout", HEAD, "--", B, "infra/environments/local/services/new.json"],
      { cwd: SCRATCH },
    );
    expect(rm).toHaveBeenCalledWith(
      `${SCRATCH}/infra/environments/local/services/c.json`,
      { force: true },
    );
    expect(rm).toHaveBeenCalledWith(
      `${SCRATCH}/infra/environments/local/services/old.json`,
      { force: true },
    );
  });
});

describe("validateRefusals refuses to judge on a stale kore build", () => {
  it("refuses, with the build's own message, without fetching main or running kore", async () => {
    vi.mocked(koreBuildRefusal).mockResolvedValue("the kore CLI is stale");
    const run = runnerFor({ merged: { local: failed("error: a claim\n") } });
    const refusals = await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [change(B)],
    });
    expect(refusals).toEqual(["the kore CLI is stale"]);
    expect(koreBuildRefusal).toHaveBeenCalledWith({ run }, ROOT, KORE_CLI);
    expect(run).not.toHaveBeenCalledWith(
      GIT,
      expect.arrayContaining(["fetch"]),
      expect.anything(),
    );
    expect(run).not.toHaveBeenCalledWith(
      "node",
      expect.anything(),
      expect.anything(),
    );
  });

  it("refuses, without validating, when the judge's kore sources are not main's", async () => {
    vi.mocked(koreSourcesRefusal).mockResolvedValue("the kore sources differ");
    const run = runnerFor({});
    const refusals = await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [change(B)],
    });
    expect(refusals).toEqual(["the kore sources differ"]);
    expect(koreSourcesRefusal).toHaveBeenCalledWith(
      { run },
      ROOT,
      SCRATCH,
      MAIN,
    );
    expect(run).not.toHaveBeenCalledWith(
      "node",
      expect.anything(),
      expect.anything(),
    );
  });
});

describe("validateRefusals fetches what it merges by commit", () => {
  it("reads origin from the judge's checkout, and fetches main and the head by commit", async () => {
    const run = runnerFor({});
    await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [change(B)],
    });
    expect(run).toHaveBeenCalledWith(GIT, ["remote", "get-url", "origin"], {
      cwd: ROOT,
    });
    for (const sha of [MAIN, HEAD]) {
      expect(run).toHaveBeenCalledWith(
        GIT,
        ["fetch", "--quiet", "--depth", "1", "origin", sha],
        { cwd: SCRATCH },
      );
    }
  });

  it("runs kore validate from the judge's built CLI in the scratch checkout, with main as the record base", async () => {
    const run = runnerFor({});
    await validateRefusals({
      runner: { run },
      root: ROOT,
      mainSha: MAIN,
      headSha: HEAD,
      files: [],
    });
    expect(run).toHaveBeenCalledWith(
      "node",
      [
        CLI,
        "validate",
        "--environment",
        "local",
        "--record-base",
        MAIN,
        "--json",
      ],
      { cwd: SCRATCH },
    );
  });

  it("removes the scratch checkout and throws when git fails", async () => {
    await expect(validate({ gitFails: "fetch" })).rejects.toThrow(JudgeError);
    expect(rm).toHaveBeenCalledWith(SCRATCH, { recursive: true, force: true });
  });
});

describe("cliBuilt", () => {
  it("is true when the judge's checkout has the built kore CLI", async () => {
    vi.mocked(access).mockResolvedValue(undefined);
    await expect(cliBuilt(ROOT)).resolves.toBe(true);
    expect(access).toHaveBeenCalledWith(CLI);
  });

  it("is false when the CLI is not built", async () => {
    vi.mocked(access).mockRejectedValue(new Error("ENOENT"));
    await expect(cliBuilt(ROOT)).resolves.toBe(false);
  });
});
