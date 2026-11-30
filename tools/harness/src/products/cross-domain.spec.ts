import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseCrossDomainTable } from "./cross-domain.js";
import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

vi.mock("./markup.js", () => ({
  markedBlock: vi.fn(),
  cellsOf: vi.fn(),
}));

const HEADER = "| Slug | Result | Needs | Owns |";
const RULE = "| --- | --- | --- | --- |";
const SHIP =
  "| ship-an-app | A real app goes live | images, app-release | `tools/*/integration/contracts/ship-an-app/**` |";
const NAMES =
  "| names-on-vps | Names served end to end | host-node | `tools/*/integration/contracts/names-on-vps/**`, `tools/kore/integration/names/**` |";

/** The block's text, as markedBlock hands it over: the non-blank lines, each with its line number. */
function fakeBlock(text: string): MarkedLine[] {
  return text
    .split("\n")
    .map((line, index) => ({ line: index + 1, text: line }))
    .filter((entry) => entry.text.trim() !== "");
}

/** A table row's cells between its outer pipes, as the layout reads them. */
function fakeCells(line: string): string[] | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return undefined;
  }
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(markedBlock).mockImplementation((text) => fakeBlock(text));
  vi.mocked(cellsOf).mockImplementation(fakeCells);
});

describe("parseCrossDomainTable, reading the rows", () => {
  it("reads each cross-domain product's slug and its owned globs, in table order", () => {
    const rows = parseCrossDomainTable([HEADER, RULE, SHIP, NAMES].join("\n"));

    expect(rows).toEqual([
      {
        slug: "ship-an-app",
        owns: ["tools/*/integration/contracts/ship-an-app/**"],
      },
      {
        slug: "names-on-vps",
        owns: [
          "tools/*/integration/contracts/names-on-vps/**",
          "tools/kore/integration/names/**",
        ],
      },
    ]);
  });

  it("reads the block between the cross-domain markers, named for its error messages", () => {
    const text = [HEADER, RULE, SHIP].join("\n");

    parseCrossDomainTable(text);

    expect(markedBlock).toHaveBeenCalledWith(
      text,
      "cross-domain",
      "cross-domain table",
    );
  });

  it("propagates the refusal when the markers are missing, so nothing is read from the table", () => {
    vi.mocked(markedBlock).mockImplementation(() => {
      throw new ProductsError("has no <!-- cross-domain:begin --> line");
    });

    expect(() => parseCrossDomainTable(HEADER)).toThrow(
      "has no <!-- cross-domain:begin --> line",
    );
    expect(cellsOf).not.toHaveBeenCalled();
  });
});

describe("parseCrossDomainTable, refusing a layout it cannot read", () => {
  it("refuses a header that is not Slug, Result, Needs, Owns in that order", () => {
    const text = ["| Slug | Needs | Result | Owns |", RULE, SHIP].join("\n");

    expect(() => parseCrossDomainTable(text)).toThrow(
      "The cross-domain table header must be | Slug | Result | Needs | Owns |, in that order.",
    );
  });

  it("refuses a table with no rule line under its header", () => {
    const text = [HEADER, "| ready | now | later | soon |", SHIP].join("\n");

    expect(() => parseCrossDomainTable(text)).toThrow(
      "The cross-domain table needs a | --- | rule line under its header.",
    );
  });

  it("refuses a line in the block that is not a table row, naming its line", () => {
    expect(() =>
      parseCrossDomainTable([HEADER, RULE, "ship-an-app is here"].join("\n")),
    ).toThrow(
      "Line 3 of the cross-domain table is not a table row; every row starts and ends with |.",
    );
  });

  it("refuses a row that does not have four cells, naming its line", () => {
    const threeCells = "| ship-an-app | A real app | images, app-release |";

    expect(() =>
      parseCrossDomainTable([HEADER, RULE, threeCells].join("\n")),
    ).toThrow(
      "Row on line 3 of the cross-domain table has 3 cells; the layout has four: Slug, Result, Needs, Owns.",
    );
  });

  it("refuses a slug that does not match the slug rule, naming its line", () => {
    const badSlug =
      "| Ship_An_App | A real app | images | `tools/*/integration/contracts/x/**` |";

    expect(() =>
      parseCrossDomainTable([HEADER, RULE, badSlug].join("\n")),
    ).toThrow(
      'Slug "Ship_An_App" on line 3 must match ^[a-z][a-z0-9-]*$; rename it in the cross-domain table.',
    );
  });

  it("refuses an owns cell whose globs are not in backticks, and says how to write them", () => {
    const bare =
      "| ship-an-app | A real app | images | tools/*/integration/contracts/ship-an-app/** |";

    expect(() =>
      parseCrossDomainTable([HEADER, RULE, bare].join("\n")),
    ).toThrow(
      'Owns "tools/*/integration/contracts/ship-an-app/**" on line 3 must list glob patterns in backticks, separated by ", ", such as `tools/*/integration/contracts/<slug>/**`.',
    );
  });

  it("refuses an empty owns cell, since a product that owns nothing cannot be audited", () => {
    const empty = "| ship-an-app | A real app | images |  |";

    expect(() =>
      parseCrossDomainTable([HEADER, RULE, empty].join("\n")),
    ).toThrow(
      "Owns on line 3 is empty; list the glob patterns the product owns, each in backticks.",
    );
  });

  it("refuses a slug that appears in two rows, since each product has one owns list", () => {
    expect(() =>
      parseCrossDomainTable([HEADER, RULE, SHIP, SHIP].join("\n")),
    ).toThrow(
      'Slug "ship-an-app" appears in two rows; a slug appears in one row only.',
    );
  });

  it("refuses a table with no rows, naming what it must list", () => {
    expect(() => parseCrossDomainTable([HEADER, RULE].join("\n"))).toThrow(
      "The cross-domain table has no rows; it must list each cross-domain product's owned paths.",
    );
  });
});
