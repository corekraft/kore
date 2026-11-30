import { beforeEach, describe, expect, it, vi } from "vitest";
import { postVerdict } from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import { numberedIssue } from "../idea/index.js";
import { FAILED, USAGE, fail } from "./decision-post-fail.js";
import { postOneVerdict } from "./decision-post-verdict.js";
import { routePorts } from "./decision-post-route.js";
import { openLedger } from "./ledger-commands.js";

// postOneVerdict is the unit: the refusals it makes before anything is posted are tested here, so the decision
// domain, the idea reader, the route ports, the ledger and the print helper are mocked (ADR 0098).

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionTwoWayCheckOn: vi.fn(),
  postVerdict: vi.fn(),
  recordVerdictRoute: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("./decision-post-fail.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-post-fail.js")>()),
  fail: vi.fn((_context: unknown, _message: string, code: number) => code),
}));
vi.mock("./decision-post-route.js", () => ({ routePorts: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

function contextWith(options: Record<string, string>) {
  const deps = {
    root: vi.fn(() => Promise.resolve("/repo")),
    stdin: vi.fn(() => Promise.resolve("the verdict")),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    fs: {},
    env: {},
  };
  return {
    deps,
    context: { options, deps, json: false } as unknown as CommandContext,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(routePorts).mockReturnValue({} as never);
  vi.mocked(numberedIssue).mockResolvedValue({
    number: 2241,
    repo: "x/y",
  } as never);
});

describe("postOneVerdict: refusals before anything is posted", () => {
  it("refuses a missing --issue with the usage line, exit 2, and no ledger opened", async () => {
    const { context } = contextWith({});

    expect(await postOneVerdict(context)).toBe(USAGE);

    expect(fail).toHaveBeenCalledWith(
      context,
      expect.stringContaining("needs --issue <number>"),
      USAGE,
    );
    expect(openLedger).not.toHaveBeenCalled();
    expect(postVerdict).not.toHaveBeenCalled();
  });

  it("refuses an --issue that is not an issue number, naming the value, with exit 2 and nothing posted", async () => {
    const { context } = contextWith({ issue: "2241x" });

    expect(await postOneVerdict(context)).toBe(USAGE);

    expect(fail).toHaveBeenCalledWith(
      context,
      '--issue "2241x" is not an issue number: give the number alone, such as 2241.',
      USAGE,
    );
    expect(openLedger).not.toHaveBeenCalled();
    expect(postVerdict).not.toHaveBeenCalled();
  });

  it("refuses when the ledger cannot be opened, with the ledger's message, exit 1, and nothing posted", async () => {
    const { context } = contextWith({ issue: "2241" });
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });

    expect(await postOneVerdict(context)).toBe(FAILED);

    expect(fail).toHaveBeenCalledWith(context, "no ledger here", FAILED);
    expect(postVerdict).not.toHaveBeenCalled();
  });
});
