import { describe, expect, it } from "vitest";
import {
  CAPABILITY_LINE_FORMAT,
  checkCapabilityLine,
  FORMAT_REFUSAL,
} from "./line.js";

const known = new Map<string, Set<string>>([
  ["factory", new Set(["capability-line", "ticket-check"])],
  ["cli", new Set(["flag-read"])],
]);

describe("checkCapabilityLine", () => {
  it("returns the domain and the slug of a text with one valid Capability line", () => {
    const text = "Title\n\nCapability: factory/capability-line\n";

    expect(checkCapabilityLine(text, known)).toEqual({
      ok: true,
      value: { domain: "factory", slug: "capability-line" },
    });
  });

  it("accepts a Capability line whose spaces at both ends are trimmed", () => {
    const text = "   Capability: cli/flag-read   ";

    expect(checkCapabilityLine(text, known)).toEqual({
      ok: true,
      value: { domain: "cli", slug: "flag-read" },
    });
  });

  it("refuses a text with no Capability line, and names the line to add", () => {
    expect(checkCapabilityLine("Title\n\nNo line here.", known)).toEqual({
      ok: false,
      error:
        "No Capability line. Add one line: Capability: <domain>/<slug>. Example: Capability: factory/capability-line.",
    });
  });

  it("refuses a text with two Capability lines, and counts them", () => {
    const text =
      "Capability: factory/capability-line\nCapability: factory/ticket-check\n";

    expect(checkCapabilityLine(text, known)).toEqual({
      ok: false,
      error: "Found 2 Capability lines. Keep exactly one.",
    });
  });

  it("refuses a Capability line whose parts are not lower case words, and gives the format", () => {
    expect(
      checkCapabilityLine("Capability: Factory/Capability_Line", known),
    ).toEqual({
      ok: false,
      error: FORMAT_REFUSAL,
    });
  });

  it("refuses a Capability line with no slash, and gives the format", () => {
    expect(checkCapabilityLine("Capability: factory", known)).toEqual({
      ok: false,
      error: FORMAT_REFUSAL,
    });
  });

  it("refuses a domain that the known map does not hold, and lists the domains", () => {
    expect(checkCapabilityLine("Capability: payments/charge", known)).toEqual({
      ok: false,
      error: "Unknown domain payments. The domains are: cli, factory.",
    });
  });

  it("refuses a slug that its domain does not hold, and lists its capabilities", () => {
    expect(checkCapabilityLine("Capability: factory/missing", known)).toEqual({
      ok: false,
      error:
        "Unknown capability factory/missing. The capabilities of factory are: capability-line, ticket-check. Use one of them, or add the entry to docs/domains/factory/CAPABILITIES.md at state decided.",
    });
  });

  it("gives the two-lines refusal to a text with two lines in a wrong format", () => {
    const text = "Capability: Bad/One\nCapability: Bad/Two\n";

    expect(checkCapabilityLine(text, known)).toEqual({
      ok: false,
      error: "Found 2 Capability lines. Keep exactly one.",
    });
  });
});

describe("CAPABILITY_LINE_FORMAT", () => {
  it("matches a valid line and refuses a line with upper case letters", () => {
    expect(
      CAPABILITY_LINE_FORMAT.test("Capability: factory/capability-line"),
    ).toBe(true);
    expect(CAPABILITY_LINE_FORMAT.test("Capability: Factory/x")).toBe(false);
  });
});
