import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { offlineRender } from "./offline-render.js";

const KORE = "/repo/tools/kore/dist/src/cli/cli.js";
const CHECKOUT = "/repo/.kore/rehearsal/flag-head-0123456789ab";
const OUT = "/repo/.kore/rehearsal/flag-on-0123456789ab";
const LOCKS = {
  chart: "/repo/.kore/rehearsal/locks-fedcba987654/platform-charts.lock.json",
  template:
    "/repo/.kore/rehearsal/locks-fedcba987654/template-images.lock.json",
};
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
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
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
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
    );

    expect(result).toEqual({ ok: true, text: "---\nkind: A\n---\nkind: B\n" });
  });

  it("refuses a render that wrote no chart, so an empty render is never compared as equal", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({});
    const result = await offlineRender(
      { runner, fs },
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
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
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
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
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
    );

    expect(run).toHaveBeenLastCalledWith("rm", ["-rf", OUT]);
    const commands = vi.mocked(run).mock.calls.map(([command]) => command);
    expect(commands).not.toContain("kubectl");
    expect(commands).not.toContain("k3d");
    expect(commands).not.toContain("tofu");
  });

  it("reports no chart when the output directory does not exist, since the render wrote nothing", async () => {
    const { runner } = runnerReturning(OK, OK);
    const { fs } = filesOf({}, withCode("ENOENT"));
    const result = await offlineRender(
      { runner, fs },
      { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
    );

    expect(result).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/wrote no chart/),
    });
  });

  it("raises a read failure that is not a missing directory, rather than reporting it as no chart", async () => {
    const { runner, run } = runnerReturning(OK, OK);
    const denied = withCode("EACCES");
    const { fs } = filesOf({}, denied);

    await expect(
      offlineRender(
        { runner, fs },
        { checkout: CHECKOUT, kore: KORE, outDir: OUT, locks: LOCKS },
      ),
    ).rejects.toBe(denied);
    expect(run).toHaveBeenLastCalledWith("rm", ["-rf", OUT]);
  });
});
