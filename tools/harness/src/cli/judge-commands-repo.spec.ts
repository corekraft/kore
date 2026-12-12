import { beforeEach, describe, expect, it, vi } from "vitest";
import { summary } from "../judge/index.js";
import { Ledger } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf, ROOT } from "./judge-command-support.js";
import { judgeCommands } from "./judge-commands.js";
import { requireFreshBundle } from "./judge-freshness.js";
import { checkedPrecheck } from "./judge-shared.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-freshness.js");
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
}));

const UNDERCURRENT = "corekraft/undercurrent";
const ORIGIN_REMOTE = "https://github.com/corekraft/kore.git\n";
const REPORT = reportOf();

function contextOf(
  options: Record<string, string>,
  json = false,
  operand: string | undefined = "42",
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const run = vi.fn(() =>
    Promise.resolve({ code: 0, stdout: ORIGIN_REMOTE, stderr: "" }),
  );
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      runner: { run },
      env: {},
      clock: CLOCK,
      stdout,
      stderr,
    },
    options,
    json,
    operand,
  );
  return { context, run, stdout, stderr };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
});

describe("harness judge precheck --repo reads a named repository in app mode", () => {
  it("runs the checked precheck for the named repository with the app flag, and exits 0 when it is ready", async () => {
    const { context, stdout } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);
    vi.mocked(summary).mockReturnValue("SUMMARY");

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(
      context,
      ROOT,
      UNDERCURRENT,
      42,
      ["bot"],
      true,
    );
    expect(stdout).toHaveBeenCalledWith(`repository: ${UNDERCURRENT}\nSUMMARY`);
  });

  it("appends no ledger event in app mode", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ friction: ["none-declared"] }),
    );
    const { context } = contextOf({ repo: UNDERCURRENT, reviewer: "bot" });

    await judgeCommands.precheck?.run(context);
    expect(Ledger).not.toHaveBeenCalled();
    expect(fake.write).not.toHaveBeenCalled();
  });

  it("exits 1 with the fix on stderr, and reads nothing, for a --repo value that is not owner/name", async () => {
    const { context, run, stderr } = contextOf({
      repo: "undercurrent",
      reviewer: "bot",
    });

    expect(await judgeCommands.precheck?.run(context)).toBe(1);
    expect(stderr.mock.calls.join("")).toContain("--repo takes owner/name");
    expect(run).not.toHaveBeenCalled();
    expect(requireFreshBundle).not.toHaveBeenCalled();
    expect(checkedPrecheck).not.toHaveBeenCalled();
  });
});

describe("harness judge precheck without --repo writes its events as before", () => {
  it("appends the precheck event and the declaration event for a platform verdict", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });
    vi.mocked(checkedPrecheck).mockResolvedValueOnce(
      reportOf({ friction: ["none-declared"] }),
    );
    const { context } = contextOf({ reviewer: "bot" });

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "precheck", number: 42 }),
    );
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "declaration.audited",
        label: "none-declared",
        number: 42,
      }),
    );
  });
});
