import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { gatedBody } from "./pr-open-prepare.js";
import { prOpenRun } from "./pr-commands.js";
import { reportOpened } from "./pr-open-report.js";
import { fixture, REQUIRED, URL, WRITER_ENV } from "./pr-open-support.js";

vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
}));
vi.mock("./pr-open-report.js", () => ({
  reportOpened:
    vi.fn<
      (
        context: CommandContext,
        url: string,
        warnings: readonly string[],
        idea: string,
        commands: readonly string[],
      ) => Promise<void>
    >(),
}));

vi.mock("./pr-open-prepare.js", () => ({
  gatedBody: vi.fn(),
}));
vi.mock("./pr-open-declaration.js", () => ({
  renderedDeclaration: vi.fn(() =>
    Promise.resolve({ body: "RENDERED\n", warnings: [] }),
  ),
}));

beforeEach(() => {
  vi.mocked(gatedBody).mockReset();
  vi.mocked(gatedBody).mockImplementation((_context, input) =>
    Promise.resolve({ body: `SIGNED\n${input.body}`, repo: "corekraft/kore" }),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(reportOpened).mockReset();
  vi.mocked(reportOpened).mockResolvedValue(undefined);
});

describe("harness pr open hands the PR gh opened, with its --run commands, to the report that runs pr evidence", () => {
  it("reports the PR gh opened with the --run commands, after gh creates it", async () => {
    const f = fixture(REQUIRED, false, WRITER_ENV, {
      run: ["npm test", "npm run lint"],
    });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(reportOpened).toHaveBeenCalledWith(f.context, URL, [], "none", [
      "npm test",
      "npm run lint",
    ]);
    const created = f.run.mock.invocationCallOrder[0] ?? 0;
    const reported = vi.mocked(reportOpened).mock.invocationCallOrder[0] ?? 0;
    expect(reported).toBeGreaterThan(created);
  });

  it("passes no commands when none were given, so pr evidence names the missing --run", async () => {
    const f = fixture(REQUIRED);
    expect(await prOpenRun(f.context)).toBe(0);
    expect(reportOpened).toHaveBeenCalledWith(f.context, URL, [], "none", []);
  });

  it("runs no evidence on a dry run, because no PR is reported", async () => {
    const f = fixture({ ...REQUIRED, "dry-run": true }, false, WRITER_ENV, {
      run: ["npm test"],
    });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(reportOpened).not.toHaveBeenCalled();
  });

  it("reports nothing when gh refuses the PR", async () => {
    const f = fixture(REQUIRED, false, WRITER_ENV, { run: ["npm test"] });
    f.run.mockResolvedValue({ code: 1, stdout: "", stderr: "no auth" });
    expect(await prOpenRun(f.context)).toBe(1);
    expect(reportOpened).not.toHaveBeenCalled();
  });
});
