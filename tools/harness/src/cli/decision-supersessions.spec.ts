import { describe, expect, it } from "vitest";
import { fakeLedger } from "./command-support.js";
import {
  forgetSupersessions,
  supersessionEvents,
} from "./decision-supersessions.js";

const EARLIER = { number: 10, supersedes: 9 } as never;
const LATER = { number: 11, supersedes: 10 } as never;

describe("supersessionEvents", () => {
  it("reads the superseded events from the ledger once, however often they are asked for", async () => {
    const { ledger, listOfKind } = fakeLedger([EARLIER]);

    await supersessionEvents(ledger);
    await supersessionEvents(ledger);
    const events = await supersessionEvents(ledger);

    expect(events).toEqual([EARLIER]);
    expect(listOfKind).toHaveBeenCalledTimes(1);
    expect(listOfKind).toHaveBeenCalledWith("decision.superseded");
  });

  it("reads each ledger on its own, so two runs never share a read", async () => {
    const first = fakeLedger([EARLIER]);
    const second = fakeLedger([LATER]);

    expect(await supersessionEvents(first.ledger)).toEqual([EARLIER]);
    expect(await supersessionEvents(second.ledger)).toEqual([LATER]);
    expect(first.listOfKind).toHaveBeenCalledTimes(1);
    expect(second.listOfKind).toHaveBeenCalledTimes(1);
  });

  it("reads the ledger again after a supersession is forgotten, so one recorded since is seen", async () => {
    const { ledger, listOfKind } = fakeLedger([EARLIER]);
    await supersessionEvents(ledger);

    listOfKind.mockResolvedValueOnce([EARLIER, LATER] as never);
    forgetSupersessions(ledger);

    expect(await supersessionEvents(ledger)).toEqual([EARLIER, LATER]);
    expect(listOfKind).toHaveBeenCalledTimes(2);
  });

  it("reads nothing when a supersession is forgotten before any read", async () => {
    const { ledger, listOfKind } = fakeLedger([EARLIER]);

    forgetSupersessions(ledger);

    expect(listOfKind).not.toHaveBeenCalled();
    expect(await supersessionEvents(ledger)).toEqual([EARLIER]);
    expect(listOfKind).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failed read: the next caller reads the ledger again", async () => {
    const { ledger, listOfKind } = fakeLedger();
    listOfKind.mockRejectedValueOnce(new Error("ledger unreadable"));
    listOfKind.mockResolvedValueOnce([EARLIER] as never);

    await expect(supersessionEvents(ledger)).rejects.toThrow(
      "ledger unreadable",
    );
    expect(await supersessionEvents(ledger)).toEqual([EARLIER]);
    expect(listOfKind).toHaveBeenCalledTimes(2);
  });
});
