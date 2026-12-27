import { describe, expect, it } from "vitest";
import { CommandError } from "../runtime/index.js";
import { flat, selectionOf } from "./capability-backfill-tickets.js";

const NEEDS_MODE =
  "This mode needs --label <product> or --tickets <n,n,...>. Add one, then rerun.";
const TICKETS_WITH_RANGE =
  "--tickets cannot go with --from or --to. Use one form, then rerun.";
const badTickets = (value: string) =>
  `--tickets must be ticket numbers split by commas, such as 5240,5242. It was "${value}". Fix it, then rerun.`;
const badFrom = (value: string) =>
  `--from must be a ticket number such as 5240. It was "${value}". Fix it, then rerun.`;
const badTo = (value: string) =>
  `--to must be a ticket number such as 5240. It was "${value}". Fix it, then rerun.`;

describe("selectionOf reads the selection options", () => {
  it("reads a label with a from and to range", () => {
    expect(
      selectionOf({ label: "kore-api", from: "5250", to: "5270" }),
    ).toEqual({ label: "kore-api", from: 5250, to: 5270 });
  });

  it("reads a label alone", () => {
    expect(selectionOf({ label: "kore-api" })).toEqual({ label: "kore-api" });
  });

  it("reads a label with a ticket list", () => {
    expect(selectionOf({ label: "kore-api", tickets: "5240" })).toEqual({
      label: "kore-api",
      tickets: [5240],
    });
  });

  it("sorts the ticket list and removes its duplicates", () => {
    expect(selectionOf({ tickets: "5242,5240,5242" })).toEqual({
      tickets: [5240, 5242],
    });
  });

  it("accepts a from equal to to", () => {
    expect(
      selectionOf({ label: "kore-api", from: "5250", to: "5250" }),
    ).toEqual({ label: "kore-api", from: 5250, to: 5250 });
  });

  it("leaves out a range option whose value is a boolean", () => {
    expect(selectionOf({ label: "kore-api", from: true, to: false })).toEqual({
      label: "kore-api",
    });
  });
});

describe("selectionOf refuses a missing mode or a ticket list with a range", () => {
  it("refuses a boolean label as a missing mode", () => {
    expect(() => selectionOf({ label: true })).toThrow(
      new CommandError(NEEDS_MODE),
    );
  });

  it("refuses a range with no label and no ticket list", () => {
    expect(() => selectionOf({ from: "5250" })).toThrow(
      new CommandError(NEEDS_MODE),
    );
  });

  it("refuses a ticket list that goes with --from", () => {
    expect(() => selectionOf({ tickets: "5240", from: "5250" })).toThrow(
      new CommandError(TICKETS_WITH_RANGE),
    );
  });

  it("refuses a ticket list that goes with --to", () => {
    expect(() => selectionOf({ tickets: "5240", to: "5270" })).toThrow(
      new CommandError(TICKETS_WITH_RANGE),
    );
  });
});

describe("selectionOf refuses a bad number and names the value", () => {
  it("refuses a from that is not a ticket number", () => {
    expect(() => selectionOf({ label: "kore-api", from: "abc" })).toThrow(
      new CommandError(badFrom("abc")),
    );
  });

  it.each(["0", "05240", "-5", ""])(
    "refuses the from value %j as not a ticket number",
    (value) => {
      expect(() => selectionOf({ label: "kore-api", from: value })).toThrow(
        new CommandError(badFrom(value)),
      );
    },
  );

  it("refuses a to that is not a ticket number", () => {
    expect(() => selectionOf({ label: "kore-api", to: "5x" })).toThrow(
      new CommandError(badTo("5x")),
    );
  });

  it("refuses a ticket list with an empty part", () => {
    expect(() => selectionOf({ tickets: "5240,,5242" })).toThrow(
      new CommandError(badTickets("5240,,5242")),
    );
  });

  it.each(["5240,x", ""])(
    "refuses the ticket list %j as not ticket numbers",
    (value) => {
      expect(() => selectionOf({ tickets: value })).toThrow(
        new CommandError(badTickets(value)),
      );
    },
  );
});

describe("selectionOf refuses a from above to and checks in order", () => {
  it("refuses a from above to and names both numbers", () => {
    expect(() =>
      selectionOf({ label: "kore-api", from: "5270", to: "5250" }),
    ).toThrow(
      new CommandError(
        "--from 5270 is above --to 5250. Swap them, then rerun.",
      ),
    );
  });

  it("checks the missing mode before a range with a bad from", () => {
    expect(() => selectionOf({ from: "x" })).toThrow(
      new CommandError(NEEDS_MODE),
    );
  });

  it("checks a ticket list with a range before a bad from", () => {
    expect(() => selectionOf({ tickets: "5240", from: "x" })).toThrow(
      new CommandError(TICKETS_WITH_RANGE),
    );
  });

  it("checks a bad from before a from above to", () => {
    expect(() =>
      selectionOf({ label: "kore-api", from: "x", to: "y" }),
    ).toThrow(new CommandError(badFrom("x")));
  });
});

describe("flat", () => {
  it("joins the lines and tabs of a text into single spaces", () => {
    expect(flat(" a\tb\n\n c ")).toBe("a b c");
  });

  it("returns an empty text for an empty text", () => {
    expect(flat("")).toBe("");
  });
});
