import { readdir, readFile } from "node:fs/promises";
import { expect, test, vi, beforeEach } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { releaseArtifacts } from "./image-copy-records.js";
import { artifactsFor, parseRelease } from "./image-copy-plan.js";

vi.mock("node:fs/promises", () => ({ readdir: vi.fn(), readFile: vi.fn() }));
vi.mock("../config/index.js", () => ({
  servicesDirectory: () => "infra/environments/vps/services",
}));
vi.mock("./image-copy-plan.js", () => ({
  artifactsFor: vi.fn(),
  parseRelease: vi.fn(),
}));

const root = "/repo";
const repository = {
  root,
  environment: { name: "vps" },
} as unknown as Repository;
const directory = `${root}/infra/environments/vps/services`;

function files(texts: Record<string, string>): void {
  vi.mocked(readdir).mockImplementation((async (path: string) => {
    if (path !== directory) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return Object.keys(texts).map((name) => name.split("/").at(-1) ?? "");
  }) as never);
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    const relative = path.slice(root.length + 1);
    const text = texts[relative];
    if (text === undefined) {
      throw new Error(`no fixture for ${relative}`);
    }
    return text;
  }) as never);
}

function git(
  log: string[],
  shows: Record<string, string>,
  logFailure?: string,
  showFailures: Record<string, string> = {},
): Runner {
  return {
    run: async (command, args) => {
      if (args[0] === "log") {
        if (logFailure !== undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: logFailure,
            code: 128,
          });
        }
        return {
          stdout: log.map((sha) => `${sha}\n`).join(""),
          stderr: "",
          code: 0,
        };
      }
      const reference = args[1] ?? "";
      const separator = reference.indexOf(":");
      const sha = reference.slice(0, separator);
      const path = reference.slice(separator + 1);
      const failure = showFailures[reference];
      if (failure !== undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: failure,
          code: 128,
        });
      }
      const text = shows[reference];
      if (text === undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: `fatal: path '${path}' does not exist in '${sha}'`,
          code: 128,
        });
      }
      return { stdout: text, stderr: "", code: 0 };
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseRelease).mockImplementation((manifest: unknown) => ({
    service: (manifest as { name: string }).name,
    components: {},
  }));
  vi.mocked(artifactsFor).mockReturnValue([]);
});

test("each release file in the environment is read in name order, and only the release files", async () => {
  files({
    "infra/environments/vps/services/web.release.json": '{"name":"web"}',
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
    "infra/environments/vps/services/auth.json": "{}",
    "infra/environments/vps/services/README.md": "text",
  });

  await releaseArtifacts(git([], {}), repository, "main");

  expect(vi.mocked(parseRelease).mock.calls.map((call) => call[1])).toEqual([
    "infra/environments/vps/services/auth.release.json",
    "infra/environments/vps/services/web.release.json",
  ]);
  expect(vi.mocked(artifactsFor).mock.calls[0]?.[0]).toEqual([
    { service: "auth", components: {} },
    { service: "web", components: {} },
  ]);
});

test("a missing services directory is no records, so no artifact and no git call", async () => {
  vi.mocked(readdir).mockRejectedValue(
    Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
  );
  const runner = git([], {});
  const run = vi.spyOn(runner, "run");

  await expect(releaseArtifacts(runner, repository, "main")).resolves.toEqual(
    [],
  );
  expect(run).not.toHaveBeenCalled();
});

test("a release file whose name is not its service is refused, naming the file", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"billing"}',
  });

  await expect(
    releaseArtifacts(git([], {}), repository, "main"),
  ).rejects.toThrow(
    "infra/environments/vps/services/auth.release.json: metadata.name must equal the file name without .release.json, which is auth",
  );
});

test("a release file that is not strict JSON is refused, naming the file", async () => {
  files({ "infra/environments/vps/services/auth.release.json": "{ not json" });

  await expect(
    releaseArtifacts(git([], {}), repository, "main"),
  ).rejects.toThrow(
    "infra/environments/vps/services/auth.release.json: the release file must be strict JSON (JSON-compatible YAML)",
  );
});

test("the history of each service is its file's commits on the branch, newest first, skipping a commit where the file is absent", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
  });
  const path = "infra/environments/vps/services/auth.release.json";
  const runner = git(["c2", "c1", "c0"], {
    [`c2:${path}`]: '{"name":"auth","at":"c2"}',
    [`c0:${path}`]: '{"name":"auth","at":"c0"}',
  });

  await releaseArtifacts(runner, repository, "main");

  const historyOf = vi.mocked(artifactsFor).mock.calls[0]?.[1];
  expect(historyOf?.("auth")).toEqual([
    { service: "auth", components: {} },
    { service: "auth", components: {} },
  ]);
  expect(
    vi
      .mocked(parseRelease)
      .mock.calls.slice(1)
      .map((call) => call[1]),
  ).toEqual([`c2:${path}`, `c0:${path}`]);
});

test("a commit where the file exists on disk but not in the commit is skipped, as an absent file is", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
  });
  const path = "infra/environments/vps/services/auth.release.json";
  const runner = git(
    ["c1", "c0"],
    { [`c0:${path}`]: '{"name":"auth","at":"c0"}' },
    undefined,
    {
      [`c1:${path}`]: `fatal: path '${path}' exists on disk, but not in 'c1'`,
    },
  );

  await releaseArtifacts(runner, repository, "main");

  expect(
    vi
      .mocked(parseRelease)
      .mock.calls.slice(1)
      .map((call) => call[1]),
  ).toEqual([`c0:${path}`]);
});

test("a git failure reading a commit's release file, other than an absent file, is rethrown naming the commit and the file", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
  });
  const path = "infra/environments/vps/services/auth.release.json";
  const runner = git(["c1"], {}, undefined, {
    [`c1:${path}`]: "fatal: loose object 3f2a is corrupt",
  });

  await expect(releaseArtifacts(runner, repository, "main")).rejects.toThrow(
    new Error(
      `c1:${path}: git could not read the release file: fatal: loose object 3f2a is corrupt. To fix: repair or refetch the checkout, then rerun the copy.`,
    ),
  );
});

test("a historical release file that is not strict JSON is refused, naming the commit and the file", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
  });
  const path = "infra/environments/vps/services/auth.release.json";
  const runner = git(["c1"], { [`c1:${path}`]: "{ not json" });

  await expect(releaseArtifacts(runner, repository, "main")).rejects.toThrow(
    `c1:${path}: the release file must be strict JSON (JSON-compatible YAML)`,
  );
});

test("a branch the checkout cannot read is named, with git's reason and the fix", async () => {
  files({
    "infra/environments/vps/services/auth.release.json": '{"name":"auth"}',
  });

  await expect(
    releaseArtifacts(
      git([], {}, "fatal: ambiguous argument 'main'"),
      repository,
      "main",
    ),
  ).rejects.toThrow(
    new Error(
      "the revert targets read the history of main, which this checkout cannot read: fatal: ambiguous argument 'main'. To fix: fetch or create the local main branch, then rerun the copy.",
    ),
  );
});
