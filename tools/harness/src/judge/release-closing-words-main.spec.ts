import { execFile } from "node:child_process";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));
vi.mock("./release-closing-words.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./release-closing-words.ts")>()),
  githubReleasePullRequests: vi.fn(),
  removeClosingWords: vi.fn(),
}));

const savedExitCode = process.exitCode;
const savedRepository = process.env["GITHUB_REPOSITORY"];
const savedReleasePull = process.env["RELEASE_PR"];
const logged: string[] = [];
const failed: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  process.exitCode = undefined;
  delete process.env["GITHUB_REPOSITORY"];
  delete process.env["RELEASE_PR"];
  logged.length = 0;
  failed.length = 0;
  vi.spyOn(console, "log").mockImplementation((text: unknown) => {
    logged.push(String(text));
  });
  vi.spyOn(console, "error").mockImplementation((text: unknown) => {
    failed.push(String(text));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = savedExitCode;
  if (savedRepository === undefined) {
    delete process.env["GITHUB_REPOSITORY"];
  } else {
    process.env["GITHUB_REPOSITORY"] = savedRepository;
  }
  if (savedReleasePull === undefined) {
    delete process.env["RELEASE_PR"];
  } else {
    process.env["RELEASE_PR"] = savedReleasePull;
  }
});

function fakeHost() {
  return {
    openReleasePullRequests: vi.fn(),
    updateBody: vi.fn(),
  };
}

async function runEntry(repository?: string): Promise<void> {
  if (repository !== undefined) {
    process.env["GITHUB_REPOSITORY"] = repository;
  }
  vi.resetModules();
  await import("./release-closing-words-main.ts");
  await vi.waitFor(() =>
    expect(logged.length + failed.length).toBeGreaterThan(0),
  );
}

test("the entry removes the closing words of the repository named by GITHUB_REPOSITORY, and says how many pull requests it edited", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.removeClosingWords).mockResolvedValue([
    {
      number: 8507,
      title: "chore(main): release 0.86.0",
      url: "https://github.com/corekraft/kore/pull/8507",
      body: "* closes #7361",
      labels: [{ name: "autorelease: pending" }],
    },
  ]);

  await runEntry("corekraft/kore");

  expect(lib.githubReleasePullRequests).toHaveBeenCalledWith(
    "corekraft/kore",
    expect.any(Function),
  );
  expect(logged).toEqual([
    "Removed the closing words from 1 release pull request(s).",
    "[chore(main): release 0.86.0](https://github.com/corekraft/kore/pull/8507)",
  ]);
  expect(process.exitCode).toBeUndefined();
});

test("the entry refuses to run without GITHUB_REPOSITORY, names the variable, and calls no gh", async () => {
  await runEntry();

  expect(failed).toEqual([
    "GITHUB_REPOSITORY is not set. GitHub Actions sets it to owner/repo; run this step there.",
  ]);
  expect(process.exitCode).toBe(1);
  expect(execFile).not.toHaveBeenCalled();
});

test("the entry reports a failed step with the next step, and exits 1", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.removeClosingWords).mockRejectedValue(
    new Error(
      "Could not read the open release pull requests. Next step: re-run.",
    ),
  );

  await runEntry("corekraft/kore");

  expect(failed).toEqual([
    "Could not read the open release pull requests. Next step: re-run.",
  ]);
  expect(process.exitCode).toBe(1);
});

test("the gh runner the entry hands over runs gh with the arguments it gets, and returns its output", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.removeClosingWords).mockResolvedValue([]);
  vi.mocked(execFile).mockImplementation(((
    _file: string,
    _args: string[],
    _options: object,
    done: (error: null, value: { stdout: string; stderr: string }) => void,
  ) => done(null, { stdout: "[]", stderr: "" })) as never);

  await runEntry("corekraft/kore");
  const gh = vi.mocked(lib.githubReleasePullRequests).mock.calls[0]?.[1];

  expect(await gh?.(["pr", "list"])).toBe("[]");
  expect(execFile).toHaveBeenCalledWith(
    "gh",
    ["pr", "list"],
    expect.objectContaining({ maxBuffer: 64 * 1024 * 1024 }),
    expect.any(Function),
  );
});

test("the gh runner names the gh command and its stderr when gh fails", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.removeClosingWords).mockResolvedValue([]);
  vi.mocked(execFile).mockImplementation(((
    _file: string,
    _args: string[],
    _options: object,
    done: (error: Error & { stderr: string }) => void,
  ) =>
    done(
      Object.assign(new Error("Command failed"), {
        stderr: "HTTP 403: Resource not accessible\n",
      }),
    )) as never);

  await runEntry("corekraft/kore");
  const gh = vi.mocked(lib.githubReleasePullRequests).mock.calls[0]?.[1];

  await expect(gh?.(["pr", "list"])).rejects.toThrow(
    "gh pr list failed: HTTP 403: Resource not accessible",
  );
});

test("the entry asks for the release pull request that release-please wrote, and passes no number when it wrote none", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.githubReleasePullRequests).mockReturnValue(fakeHost());
  vi.mocked(lib.removeClosingWords).mockResolvedValue([]);
  process.env["RELEASE_PR"] = JSON.stringify({ number: 8514, title: "x" });

  await runEntry("corekraft/kore");

  expect(lib.removeClosingWords).toHaveBeenCalledWith(expect.anything(), 8514);
});

test("the entry passes no release pull request number when release-please wrote none", async () => {
  const lib = await import("./release-closing-words.ts");
  vi.mocked(lib.githubReleasePullRequests).mockReturnValue(fakeHost());
  vi.mocked(lib.removeClosingWords).mockResolvedValue([]);

  await runEntry("corekraft/kore");

  expect(lib.removeClosingWords).toHaveBeenCalledWith(
    expect.anything(),
    undefined,
  );
});
