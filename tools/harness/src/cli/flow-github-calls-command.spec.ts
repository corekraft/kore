import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { githubCallers } from "../flow/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { testHarness } from "../testing/index.js";
import { parseWindowFlags } from "./flow-commands-flags.js";
import { openLedger } from "./ledger-commands.js";
import { githubCalls } from "./flow-github-calls-command.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./ledger-commands.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ledger-commands.js")>()),
  openLedger: vi.fn(),
}));
vi.mock("./flow-commands-flags.js", () => ({ parseWindowFlags: vi.fn() }));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  githubCallers: vi.fn(),
}));

const NOW = new Date("2026-12-10T11:00:00.000Z");
const DAY_AGO = "2026-12-09T11:00:00.000Z";

const FIGURES = {
  requests: 5,
  callers: [
    { role: "writer", command: "pr checks", requests: 3 },
    { role: null, command: "api repos", requests: 2 },
  ],
  pulls: [
    { number: 7, requests: 3 },
    { number: 8, requests: 0 },
  ],
  unattributed: 2,
};

type Options = Record<string, string | boolean>;

function contextOf(options: Options = {}, json = false) {
  const h = testHarness({ files: {} });
  h.deps.clock = { now: () => NOW } as unknown as CliDeps["clock"];
  const context: CommandContext = { json, options, deps: h.deps };
  return { context, out: () => h.out(), err: () => h.err() };
}

let ledger: { list: Mock; record: Mock };

beforeEach(() => {
  ledger = {
    list: vi.fn(async () => ({ events: [], skipped: 2 })),
    record: vi.fn(),
  };
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledger as never });
  vi.mocked(parseWindowFlags).mockReturnValue({} as never);
  vi.mocked(githubCallers).mockReturnValue(FIGURES);
});

describe("flow github-calls: the window it reads", () => {
  it("reads the 24 hours before now when no --since is given", async () => {
    await githubCalls.run(contextOf().context);

    expect(githubCallers).toHaveBeenCalledWith(expect.any(Array), [
      Date.parse(DAY_AGO),
      NOW.getTime(),
    ]);
  });

  it("reads the window the flag parser gives for --since and --until", async () => {
    const since = new Date("2026-12-08T00:00:00Z");
    const until = new Date("2026-12-08T12:00:00Z");
    vi.mocked(parseWindowFlags).mockReturnValue({ since, until } as never);
    const options = {
      since: "2026-12-08T00:00:00Z",
      until: "2026-12-08T12:00:00Z",
    };

    await githubCalls.run(contextOf(options).context);

    expect(parseWindowFlags).toHaveBeenCalledWith(options);
    expect(githubCallers).toHaveBeenCalledWith(expect.any(Array), [
      since.getTime(),
      until.getTime(),
    ]);
  });

  it("refuses a window the flag parser rejects, with exit 2, its message, and no read", async () => {
    vi.mocked(parseWindowFlags).mockReturnValue({
      error: 'Invalid --since "yesterday".',
    });
    const { context, err } = contextOf({ since: "yesterday" });

    expect(await githubCalls.run(context)).toBe(2);
    expect(err()).toContain('Invalid --since "yesterday".');
    expect(openLedger).not.toHaveBeenCalled();
    expect(githubCallers).not.toHaveBeenCalled();
  });

  it("refuses a window with no length, with exit 2 and the fix", async () => {
    const at = new Date("2026-12-10T00:00:00Z");
    vi.mocked(parseWindowFlags).mockReturnValue({
      since: at,
      until: at,
    } as never);
    const { context, err } = contextOf({
      since: "2026-12-10T00:00:00Z",
      until: "2026-12-10T00:00:00Z",
    });

    expect(await githubCalls.run(context)).toBe(2);
    expect(err()).toContain("no length");
    expect(err()).toContain(
      "Give a --since before the --until, or a later --until.",
    );
    expect(openLedger).not.toHaveBeenCalled();
    expect(githubCallers).not.toHaveBeenCalled();
  });
});

describe("flow github-calls: the output", () => {
  it("prints the window, the request total, the largest callers and each merged pull request as text", async () => {
    const { context, out } = contextOf();

    expect(await githubCalls.run(context)).toBe(0);
    expect(out()).toContain(
      `GitHub calls from ${DAY_AGO} to ${NOW.toISOString()}: 5 requests`,
    );
    expect(out()).toContain("  writer pr checks: 3");
    expect(out()).toContain("  no role api repos: 2");
    expect(out()).toContain("  #7: 3 requests");
    expect(out()).toContain("  #8: 0 requests");
    expect(out()).toContain(
      "Not attributed to a merged pull request: 2 requests",
    );
  });

  it("prints one JSON object with the window, the figures and the skipped lines, with --json", async () => {
    const { context, out } = contextOf({}, true);

    await githubCalls.run(context);

    expect(JSON.parse(out())).toEqual({
      since: DAY_AGO,
      until: NOW.toISOString(),
      requests: 5,
      callers: FIGURES.callers,
      pulls: FIGURES.pulls,
      unattributed: 2,
      skippedLines: 2,
    });
  });

  it("says that no gh call was recorded when the window holds none", async () => {
    vi.mocked(githubCallers).mockReturnValue({
      requests: 0,
      callers: [],
      pulls: [],
      unattributed: 0,
    });
    const { context, out } = contextOf();

    await githubCalls.run(context);

    expect(out()).toContain("No gh calls recorded in this window.");
  });

  it("says that no merged pull request is in the window when none is", async () => {
    vi.mocked(githubCallers).mockReturnValue({ ...FIGURES, pulls: [] });
    const { context, out } = contextOf();

    await githubCalls.run(context);

    expect(out()).toContain("Merged pull requests: none in this window");
  });

  it("states that the harness runner's requests and the rate limit are not counted", async () => {
    const { context, out } = contextOf();

    await githubCalls.run(context);

    expect(out()).toContain("harness runner");
    expect(out()).toContain("rate limit");
  });
});

describe("flow github-calls: what it reads and writes", () => {
  it("reads the ledger and records nothing", async () => {
    await githubCalls.run(contextOf().context);

    expect(ledger.list).toHaveBeenCalled();
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("opens the ledger that the --ledger flag names", async () => {
    const { context } = contextOf({ ledger: "shared/ledger.jsonl" });
    await githubCalls.run(context);
    expect(githubCalls.options).toHaveProperty("ledger", "string");
    expect(openLedger).toHaveBeenCalledWith(context);
  });

  it("exits 1, with the ledger's own message, when no ledger can be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "No ledger found." });
    const { context, err } = contextOf();

    expect(await githubCalls.run(context)).toBe(1);
    expect(err()).toContain("No ledger found.");
  });
});
