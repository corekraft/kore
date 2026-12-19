import { describe, expect, it } from "vitest";
import { addCapabilityLine, ticketsLacking } from "./backfill.js";
import { FORMAT_REFUSAL } from "./line.js";

const LINE = "Capability: factory/capability-line";
const ALREADY =
  "The body already has a Capability line. Edit that line. Do not add a second one.";

describe("addCapabilityLine", () => {
  it("adds the line after the body, with two newlines before it and one after it", () => {
    expect(addCapabilityLine("Title\n\nSome text\n", LINE)).toBe(
      `Title\n\nSome text\n\n${LINE}\n`,
    );
  });

  it("removes every trailing newline of the body before it adds the line", () => {
    expect(addCapabilityLine("Title\n\n\n\n", LINE)).toBe(`Title\n\n${LINE}\n`);
  });

  it("removes trailing Windows line ends as newlines too", () => {
    expect(addCapabilityLine("Title\r\n\r\n", LINE)).toBe(`Title\n\n${LINE}\n`);
  });

  it("keeps every other byte of the body, spaces included", () => {
    expect(addCapabilityLine("  Title  \nbody  \n", LINE)).toBe(
      `  Title  \nbody  \n\n${LINE}\n`,
    );
  });

  it("refuses a body that already has a Capability line, and names the line to edit", () => {
    const body = "Title\n\nCapability: cli/flag-read\n";

    expect(() => addCapabilityLine(body, LINE)).toThrow(ALREADY);
  });

  it("refuses a body whose Capability line is malformed, as it already has one", () => {
    expect(() => addCapabilityLine("Capability: Bad\n", LINE)).toThrow(ALREADY);
  });

  it("refuses a body with an indented Capability line, as the checker reads it as a line", () => {
    expect(() =>
      addCapabilityLine("Title\n\n  Capability: cli/flag-read\n", LINE),
    ).toThrow(ALREADY);
  });

  it("refuses a body whose Capability line has no space after the colon, as the checker reads it as a line", () => {
    expect(() =>
      addCapabilityLine("Title\n\nCapability:cli/flag-read\n", LINE),
    ).toThrow(ALREADY);
  });

  it("refuses a line that does not match the format, and names the format", () => {
    expect(() =>
      addCapabilityLine("Title\n", "Capability: Factory/Line"),
    ).toThrow(FORMAT_REFUSAL);
  });

  it("refuses a line with no Capability prefix", () => {
    expect(() =>
      addCapabilityLine("Title\n", "factory/capability-line"),
    ).toThrow(FORMAT_REFUSAL);
  });

  it("refuses a line with words after the slug", () => {
    expect(() =>
      addCapabilityLine("Title\n", "Capability: factory/capability-line now"),
    ).toThrow(FORMAT_REFUSAL);
  });
});

describe("ticketsLacking", () => {
  it("lists the numbers whose body has no Capability line, in ascending order", () => {
    expect(
      ticketsLacking([
        { number: 9, body: "No line here." },
        { number: 3, body: "Title\n\nCapability: cli/flag-read\n" },
        { number: 5, body: "Another body." },
      ]),
    ).toEqual([5, 9]);
  });

  it("lists a number once even when it appears twice in the list", () => {
    expect(
      ticketsLacking([
        { number: 7, body: "First." },
        { number: 7, body: "Second." },
      ]),
    ).toEqual([7]);
  });

  it("returns an empty list when every body has a Capability line", () => {
    expect(
      ticketsLacking([{ number: 1, body: "Capability: cli/flag-read" }]),
    ).toEqual([]);
  });

  it("returns an empty list for an empty input", () => {
    expect(ticketsLacking([])).toEqual([]);
  });
});
