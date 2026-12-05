import { describe, expect, it, vi } from "vitest";
import { carriedRound } from "../decision/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  carriedRound: vi.fn(),
}));

const REPO = "corekraft/kore";
const CONTEXT = contextWith({ runner: {} }, {}, false);

describe("carriedOfPort reads the ledger's supersessions once per run", () => {
  it("gives each open decision its carried round, reading the ledger once for a chain of three", async () => {
    const { ledger, list } = fakeLedger([
      { number: 10, supersedes: 9 },
      { number: 9, supersedes: 8 },
    ]);
    vi.mocked(carriedRound).mockImplementation(async (ports, issue) => {
      const [earlier] = await ports.supersededBy(issue);
      return earlier === undefined
        ? undefined
        : { from: earlier, verdicts: [] };
    });

    expect(await carriedOfPort(CONTEXT, REPO, ledger)(10)).toEqual({
      value: { from: 9, verdicts: [] },
    });
    expect(await carriedOfPort(CONTEXT, REPO, ledger)(9)).toEqual({
      value: { from: 8, verdicts: [] },
    });
    expect(await carriedOfPort(CONTEXT, REPO, ledger)(11)).toEqual({
      value: undefined,
    });
    expect(await carriedOfPort(CONTEXT, REPO, ledger)(8)).toEqual({
      value: undefined,
    });

    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ kind: "decision.superseded" });
  });
});
