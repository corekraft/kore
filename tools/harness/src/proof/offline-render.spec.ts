import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { THROWAWAY_FLAG, withStdinPipe } from "../evidence/index.js";
import { offlineRender } from "./offline-render.js";

vi.mock("../evidence/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withStdinPipe: vi.fn((runner: Runner) => runner),
}));

const KORE = "/repo/tools/kore/dist/src/cli/cli.js";
const CHECKOUT = "/repo/.kore/rehearsal/flag-head-0123456789ab";
const OUT = "/repo/.kore/rehearsal/flag-on-0123456789ab";
const LOCKS = {
  chart: "/repo/.kore/rehearsal/locks-fedcba987654/platform-charts.lock.json",
  template:
    "/repo/.kore/rehearsal/locks-fedcba987654/template-images.lock.json",
};
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

function runnerReturning(...results: RunResult[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { run, runner };
}

function filesOf(files: Record<string, string>, listing?: Error) {
  const readFile = vi.fn<FileSystem["readFile"]>((path) => {
    const text = files[path];
    return text === undefined
      ? Promise.reject(new Error(`ENOENT ${path}`))
      : Promise.resolve(text);
  });
  const readdir = vi.fn<FileSystem["readdir"]>((dir) =>
    listing !== undefined
      ? Promise.reject(listing)
      : Promise.resolve(
          Object.keys(files)
            .filter((path) => path.startsWith(`${dir}/`))
            .map((path) => path.slice(dir.length + 1)),
        ),
  );
  return { fs: { readdir, readFile }, readFile };
}

function withCode(code: string): Error {
  return Object.assign(new Error(`${code}: test`), { code });
}

describe("offlineRender", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the checkout with kore's offline platform render into the output directory, in the local environment", async () => {
    const { run, runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({ [`${OUT}/a.yaml`]: "kind: A\n" });
    await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(run).toHaveBeenNthCalledWith(
      1,
      "node",
      [
        KORE,
        "platform",
        "render",
        "--offline",
        "--environment",
        "local",
        "--output",
        OUT,
        "--platform-chart-lock",
        LOCKS.chart,
        "--platform-template-lock",
        LOCKS.template,
      ],
      { cwd: CHECKOUT },
    );
  });

  it("reads the chart files back as one text in name order, each ending in a newline", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({
      [`${OUT}/b.yaml`]: "---\nkind: B\n",
      [`${OUT}/a.yaml`]: "---\nkind: A",
      [`${OUT}/notes.txt`]: "not a chart\n",
    });
    const result = await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(result).toEqual({ ok: true, text: "---\nkind: A\n---\nkind: B\n" });
  });
});

describe("offlineRender gives a throwaway admin password on stdin, never on argv", () => {
  const PASSWORD = "throwaway-value-from-the-comparison";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hands the password to the stdin pipe, and renders through that pipe with the flag and no password in any argument", async () => {
    const piped = runnerReturning(OK);
    vi.mocked(withStdinPipe).mockReturnValueOnce(piped.runner);
    const { run, runner } = runnerReturning(OK);
    const { fs } = filesOf({ [`${OUT}/a.yaml`]: "kind: A\n" });
    await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
        throwawayAdminPassword: PASSWORD,
      },
    );

    expect(withStdinPipe).toHaveBeenCalledWith(runner, PASSWORD);
    const [command, args, options] = piped.run.mock.calls[0] ?? [];
    expect(command).toBe("node");
    expect(args).toContain(THROWAWAY_FLAG);
    expect(args?.join("\n")).not.toContain(PASSWORD);
    expect(options).toEqual({ cwd: CHECKOUT, input: PASSWORD });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gives the render neither the flag nor stdin when no password is given, so its arguments are unchanged", async () => {
    const { run, runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({ [`${OUT}/a.yaml`]: "kind: A\n" });
    await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(withStdinPipe).toHaveBeenCalledWith(runner, undefined);
    const [, args, options] = vi.mocked(run).mock.calls[0] ?? [];
    expect(args).not.toContain(THROWAWAY_FLAG);
    expect(options).toEqual({ cwd: CHECKOUT });
  });
});

describe("offlineRender refuses an empty render", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses a render that wrote no chart, so an empty render is never compared as equal", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({});
    const result = await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(result).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/wrote no chart/),
    });
  });
});

describe("offlineRender when the render fails, cleans up, or cannot be listed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names the render's own error when kore exits non-zero, and never reads the output", async () => {
    const { runner } = runnerReturning(
      {
        code: 1,
        stdout: "",
        stderr:
          "error: helm template failed (1): values don't meet the schema\n",
      },
      OK,
    );
    const { fs, readFile } = filesOf({});
    const result = await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(result).toMatchObject({
      ok: false,
      reason: expect.stringContaining("helm template failed"),
    });
    expect(readFile).not.toHaveBeenCalled();
  });

  it("removes its output directory whatever the render gave, and sends the runner no cluster command", async () => {
    const { run, runner } = runnerReturning(
      { code: 1, stdout: "", stderr: "boom" },
      OK,
    );
    const { fs } = filesOf({});
    await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(run).toHaveBeenLastCalledWith("rm", ["-rf", OUT]);
    const commands = vi.mocked(run).mock.calls.map(([command]) => command);
    expect(commands).not.toContain("kubectl");
    expect(commands).not.toContain("k3d");
    expect(commands).not.toContain("tofu");
  });
});

describe("offlineRender reports a missing output as no chart", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports no chart when the output directory does not exist, since the render wrote nothing", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({}, withCode("ENOENT"));
    const result = await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(result).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/wrote no chart/),
    });
  });
});

describe("offlineRender raises a read failure it cannot name as no chart", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("raises a read failure that is not a missing directory, rather than reporting it as no chart", async () => {
    const { runner, run } = runnerReturning(OK, OK);
    const denied = withCode("EACCES");
    const { fs } = filesOf({}, denied);

    await expect(
      offlineRender(
        { runner, fs },
        {
          checkout: CHECKOUT,
          kore: KORE,
          outDir: OUT,
          locks: LOCKS,
          commit: COMMIT,
        },
      ),
    ).rejects.toBe(denied);
    expect(run).toHaveBeenLastCalledWith("rm", ["-rf", OUT]);
  });
});

describe("offlineRender compares the render without its checkout's own commit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("replaces the checkout's own commit with a placeholder, so a head and main that differ only by their commits render alike", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({
      [`${OUT}/a.yaml`]: `targetRevision: "${COMMIT}"\nrevision: "${COMMIT}"\n`,
    });
    const result = await offlineRender(
      { runner, fs },
      {
        checkout: CHECKOUT,
        kore: KORE,
        outDir: OUT,
        locks: LOCKS,
        commit: COMMIT,
      },
    );

    expect(result).toEqual({
      ok: true,
      text: 'targetRevision: "<checkout-commit>"\nrevision: "<checkout-commit>"\n',
    });
  });
});
