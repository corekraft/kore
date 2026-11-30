import { beforeEach, describe, expect, it, vi } from "vitest";
import { ladderReport, type LadderFall } from "../flow/index.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import {
  EMPTY_LADDER_READ,
  NOW,
  context,
  ladderReportWith,
} from "./decision-two-way-digest-support.js";
import { readLadder } from "./flow-ladder-facts.js";

// readFalls is the unit: the ladder read and the ladder report are mocked, so each test asserts what it
// hands the ladder as of the clock, and what it returns for the digest.

vi.mock("../flow/index.js");
vi.mock("./flow-ladder-facts.js");

/** A fall the ladder reports: kore-x held a built rung and lost it on the 23rd. */
const FALL: LadderFall = {
  capability: "kore-x",
  product: "kore",
  rung: "built",
  at: new Date("2026-11-23T09:00:00Z"),
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readLadder).mockResolvedValue(EMPTY_LADDER_READ);
  vi.mocked(ladderReport).mockReturnValue(ladderReportWith([]));
});

describe("readFalls: the ladder the digest reads", () => {
  it("reads the ladder the way flow ladder does, and reports it as of the clock", async () => {
    const { ctx } = context();

    await readFalls(ctx);

    expect(readLadder).toHaveBeenCalledWith(ctx);
    expect(ladderReport).toHaveBeenCalledWith(
      {
        capabilities: [],
        items: new Map(),
        reverts: [],
        reopens: [],
        closes: new Map(),
        adrs: new Map(),
        proofs: new Map(),
        activations: new Map(),
      },
      NOW,
    );
  });

  it("returns each fall the ladder reports, with the time it was lost as an ISO time", async () => {
    vi.mocked(ladderReport).mockReturnValue(ladderReportWith([FALL]));
    const { ctx } = context();

    expect(await readFalls(ctx)).toEqual([
      {
        capability: "kore-x",
        product: "kore",
        rung: "built",
        at: "2026-11-23T09:00:00.000Z",
      },
    ]);
  });

  it("returns no fall when the ladder reports none", async () => {
    const { ctx } = context();

    expect(await readFalls(ctx)).toEqual([]);
  });

  it("returns the ladder's own message when the ladder cannot be read, so the digest refuses with it", async () => {
    const message =
      "gh returned an unreadable answer for issue 2264; rerun the command.";
    vi.mocked(readLadder).mockResolvedValue({ error: message });
    const { ctx } = context();

    expect(await readFalls(ctx)).toBe(message);
    expect(ladderReport).not.toHaveBeenCalled();
  });
});
