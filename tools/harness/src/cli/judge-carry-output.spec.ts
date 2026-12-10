import { describe, expect, it } from "vitest";
import { carryJson, carryLines } from "./judge-carry-output.js";

const EARLIER = "0123456789abcdef0123456789abcdef01234567";
const CURRENT = "abcdef0123456789abcdef0123456789abcdef01";

describe("carryLines", () => {
  it("names the earlier head, the head it moves to and the outcome, on one line", () => {
    expect(
      carryLines([{ from: EARLIER, to: CURRENT, outcome: "would carry" }]),
    ).toBe("carry: head 0123456 would carry to head abcdef0\n");
    expect(
      carryLines([{ from: EARLIER, to: CURRENT, outcome: "carried" }]),
    ).toBe("carry: head 0123456 carried to head abcdef0\n");
  });

  it("prints one line for each carry, in order", () => {
    const other = "1111111222222223333333344444444555555556";

    expect(
      carryLines([
        { from: EARLIER, to: CURRENT, outcome: "carried" },
        { from: other, to: CURRENT, outcome: "would carry" },
      ]),
    ).toBe(
      "carry: head 0123456 carried to head abcdef0\ncarry: head 1111111 would carry to head abcdef0\n",
    );
  });

  it("prints nothing when no verdict was carried", () => {
    expect(carryLines([])).toBe("");
  });
});

describe("carryJson", () => {
  it("gives the carries under carries, with each full head", () => {
    expect(
      carryJson([{ from: EARLIER, to: CURRENT, outcome: "carried" }]),
    ).toEqual({
      carries: [{ from: EARLIER, to: CURRENT, outcome: "carried" }],
    });
  });

  it("adds no carries key when no verdict was carried", () => {
    expect(carryJson([])).toEqual({});
  });
});
