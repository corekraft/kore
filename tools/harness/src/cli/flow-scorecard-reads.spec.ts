import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaRepository } from "../idea/index.js";
import { ghJson } from "../ledger/index.js";
import { linkedIssuesOf } from "../products/index.js";
import { contextWith } from "./command-support.js";
import { readScorecardSource } from "./flow-scorecard-reads.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("../products/index.js", () => ({ linkedIssuesOf: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const NOW = new Date("2026-12-15T12:00:00.000Z");
const EVENTS = [{ kind: "owner.asked" }];
const label = (name: string) => ({ name });

let answers: Record<string, unknown>;
let searches: string[];

function answerFor(args: readonly string[]): unknown {
  const state = args[args.indexOf("--state") + 1] ?? "";
  const search = args.includes("--search")
    ? (args[args.indexOf("--search") + 1] ?? "")
    : "";
  if (search !== "") {
    searches.push(`${args[0]} ${search}`);
  }
  return answers[`${args[0]} ${state}`];
}

beforeEach(() => {
  searches = [];
  answers = {
    "issue closed": [
      {
        number: 1,
        labels: [label("product-cli")],
        closedAt: "2026-12-10T00:00:00Z",
        stateReason: "COMPLETED",
      },
    ],
    "issue all": [{ number: 6, createdAt: "2026-12-11T00:00:00Z" }],
    "pr merged": [{ number: 50, body: "merged-body" }],
    "pr open": [
      { number: 60, body: "open-body" },
      { number: 61, body: "open-body" },
    ],
    "issue open": [
      {
        number: 5,
        title: "five",
        body: "b5",
        labels: [label("product-factory")],
      },
      {
        number: 6,
        title: "six",
        body: "b6",
        labels: [label("shape:decision")],
      },
    ],
  };
  vi.mocked(ghJson).mockImplementation(async (_, __, args) => answerFor(args));
  vi.mocked(linkedIssuesOf).mockImplementation((body) =>
    body === "open-body" ? [5, 404] : [1],
  );
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list: async () => ({ events: EVENTS, skipped: 3 }) },
  } as unknown as Awaited<ReturnType<typeof openLedger>>);
  vi.mocked(IdeaRepository).mockImplementation(
    class {
      list = async () => [
        { number: "0001", harness: { metric: "m" } },
        { number: "0002" },
      ];
    } as unknown as typeof IdeaRepository,
  );
});

const read = () =>
  readScorecardSource(contextWith({ root: async () => "/repo" }), "o/r", NOW);

describe("the scorecard's reads", () => {
  it("gathers closed issues, merged links, work in flight, open decisions and harness ideas", async () => {
    const source = await read();
    if ("error" in source) {
      throw new Error(source.error);
    }
    expect(source.facts.closed).toEqual([
      {
        number: 1,
        labels: ["product-cli"],
        closedAt: "2026-12-10T00:00:00Z",
        stateReason: "COMPLETED",
      },
    ]);
    expect([...source.facts.mergedLinks]).toEqual([1]);
    expect(source.facts.inFlight).toEqual([
      { number: 5, labels: ["product-factory"] },
    ]);
    expect(source.facts.events).toEqual(EVENTS);
    expect(source.skippedLines).toBe(3);
    expect(source.facts.decisions).toEqual([
      { number: 6, createdAt: "2026-12-11T00:00:00Z" },
    ]);
    expect(source.open).toEqual([{ issue: 6, title: "six", body: "b6" }]);
    expect([...source.harnessIdeas]).toEqual(["0001"]);
  });

  it("reads two weeks of closes and four weeks of merges, a week at a time", async () => {
    await read();
    expect(searches).toEqual([
      "issue closed:2026-12-01..2026-12-08",
      "issue closed:2026-12-08..2026-12-15",
      "pr merged:2026-11-17..2026-11-24",
      "pr merged:2026-11-24..2026-12-01",
      "pr merged:2026-12-01..2026-12-08",
      "pr merged:2026-12-08..2026-12-15",
      "issue created:2026-12-01..2026-12-08",
      "issue created:2026-12-08..2026-12-15",
    ]);
  });

  it("refuses a listing that reached gh's limit, so no figure is counted short", async () => {
    answers["pr open"] = Array.from({ length: 1000 }, (_, number) => ({
      number,
      body: "",
    }));
    expect(await read()).toEqual({
      error: expect.stringContaining("1000 open pull requests"),
    });
  });

  it("reports a failed gh read", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh said no");
    expect(await read()).toEqual({ error: "gh said no" });
  });

  it("reports a ledger that cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger" });
    expect(await read()).toEqual({ error: "no ledger" });
  });
});
