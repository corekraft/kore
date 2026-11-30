// The plan of a domain move: from the tree and the classification list to the git moves and file writes that move one domain's ADRs (#2315).
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import { unclassifiedNumbers, type Classified } from "./classification.js";
import { AdrError } from "./layout.js";
import { rewriteLinks } from "./move-links.js";
import { planMove, type MarkdownFile } from "./move-plan.js";
import { renderMoved } from "./moved-list.js";

vi.mock("./classification.js", async (original) => ({
  ...(await original<typeof import("./classification.js")>()),
  unclassifiedNumbers: vi.fn(),
}));
vi.mock("./move-links.js", () => ({ rewriteLinks: vi.fn() }));
vi.mock("./moved-list.js", async (original) => ({
  ...(await original<typeof import("./moved-list.js")>()),
  renderMoved: vi.fn(),
}));

const unclassified = vi.mocked(unclassifiedNumbers);
const rewrite = vi.mocked(rewriteLinks);
const render = vi.mocked(renderMoved);

const ROOT_ONE = "docs/decisions/0001-first.md";
const ROOT_TWO = "docs/decisions/0002-second.md";
const CLI_TWO = "docs/domains/cli/decisions/0002-second.md";
const CLI_FOUR = "docs/domains/cli/decisions/0004-fourth.md";
const TELEMETRY = "docs/domains/telemetry/decisions/0003-third.md";

const LIST: Classified[] = [
  { number: "0001", home: "platform", why: "every domain" },
  { number: "0002", home: "cli", why: "the CLI" },
  { number: "0003", home: "telemetry", why: "the collector" },
  { number: "0004", home: "cli", why: "the CLI again" },
];
const MOVED_MAP = new Map([
  [ROOT_TWO, CLI_TWO],
  ["docs/decisions/0004-fourth.md", CLI_FOUR],
]);

const md = (path: string, text = `text of ${path}`): MarkdownFile => ({
  path,
  text,
});

/** The tree before the cli move: 0002 and 0004 at the root, 0003 already in telemetry. */
function before(markdown: MarkdownFile[] = []) {
  return {
    slug: "cli",
    list: LIST,
    adrs: [
      { path: ROOT_ONE, number: "0001" },
      { path: ROOT_TWO, number: "0002" },
      { path: "docs/decisions/0004-fourth.md", number: "0004" },
      { path: TELEMETRY, number: "0003" },
    ],
    markdown,
  };
}

beforeEach(() => {
  unclassified.mockReturnValue([]);
  rewrite.mockImplementation((text) => text);
  render.mockReturnValue("moved list");
});

describe("planMove: refusals, before anything moves", () => {
  it("refuses an ADR number the classification list has no entry for, naming it and the fix", () => {
    unclassified.mockReturnValue(["0005", "0007"]);
    expect(() => planMove(before())).toThrow(
      new AdrError(
        "ADR 0005, 0007 have no entry in docs/decisions/classification.yaml; add each number with its home domain or platform (write-adr skill), then rerun. Nothing was moved.",
      ),
    );
    expect(unclassified.mock.calls).toEqual([
      [LIST, ["0001", "0002", "0004", "0003"]],
    ]);
    expect(rewrite).not.toHaveBeenCalled();
  });

  it("refuses to move the platform ADRs, which stay in docs/decisions", () => {
    expect(() => planMove({ ...before(), slug: "platform" })).toThrow(
      new AdrError(
        "platform ADRs stay in docs/decisions; pass a domain slug from docs/domains/context-map.md.",
      ),
    );
  });

  it("refuses a domain's ADR that sits in another domain's folder", () => {
    const tree = before();
    tree.adrs[1] = {
      path: "docs/domains/identity/decisions/0002-second.md",
      number: "0002",
    };
    expect(() => planMove(tree)).toThrow(
      new AdrError(
        "ADR 0002 is in docs/domains/identity/decisions/0002-second.md, but docs/decisions/classification.yaml sends it to cli; correct its home in the list or move it back to docs/decisions, then rerun.",
      ),
    );
  });
});

describe("planMove: the moves and link rewrites of one domain", () => {
  it("moves each of the domain's ADRs from docs/decisions into its decisions folder, and no other ADR", () => {
    expect(planMove(before()).moves).toEqual([
      { from: ROOT_TWO, to: CLI_TWO },
      { from: "docs/decisions/0004-fourth.md", to: CLI_FOUR },
    ]);
  });

  it("rewrites every Markdown file's links from where it was written to where it lives after the move", () => {
    planMove(before([md("docs/index.md"), md(ROOT_TWO), md(ROOT_ONE)]));
    expect(rewrite.mock.calls).toEqual([
      [
        "text of docs/index.md",
        { from: "docs/index.md", to: "docs/index.md", moved: MOVED_MAP },
      ],
      [
        "text of " + ROOT_TWO,
        { from: ROOT_TWO, to: CLI_TWO, moved: MOVED_MAP },
      ],
      [
        "text of " + ROOT_ONE,
        { from: ROOT_ONE, to: ROOT_ONE, moved: MOVED_MAP },
      ],
    ]);
  });

  it("writes each changed file at its path after the move, and no unchanged file", () => {
    rewrite.mockImplementation((text, { to }) =>
      to === ROOT_ONE ? text : `rewritten ${to}`,
    );
    expect(
      planMove(
        before([
          md("docs/index.md"),
          md(ROOT_TWO),
          md(ROOT_ONE),
          md("docs/decisions/moved.md", "moved list"),
        ]),
      ).writes,
    ).toEqual([
      {
        path: "docs/domains/cli/decisions/0002-second.md",
        text: `rewritten ${CLI_TWO}`,
      },
      { path: "docs/index.md", text: "rewritten docs/index.md" },
    ]);
  });
});

describe("planMove: moved.md and a second run", () => {
  it("lists every ADR in a domain folder after the move in moved.md, earlier domains included", () => {
    const writes = planMove(before()).writes;
    expect(render.mock.calls).toEqual([
      [
        [
          { number: "0002", home: "cli", path: CLI_TWO },
          { number: "0004", home: "cli", path: CLI_FOUR },
          { number: "0003", home: "telemetry", path: TELEMETRY },
        ],
      ],
    ]);
    expect(writes).toEqual([
      { path: "docs/decisions/moved.md", text: "moved list" },
    ]);
  });

  it("does not rewrite moved.md through the link rewrite, since it is generated", () => {
    planMove(before([md("docs/decisions/moved.md", "old list")]));
    expect(rewrite).not.toHaveBeenCalled();
  });

  it("plans nothing on a second run over a tree already moved", () => {
    const tree = {
      ...before([
        md(CLI_TWO),
        md("docs/index.md"),
        md("docs/decisions/moved.md", "moved list"),
      ]),
      adrs: [
        { path: ROOT_ONE, number: "0001" },
        { path: CLI_TWO, number: "0002" },
        { path: TELEMETRY, number: "0003" },
        { path: CLI_FOUR, number: "0004" },
      ],
    };
    expect(planMove(tree)).toEqual({ moves: [], writes: [] });
    expect(rewrite.mock.calls[0]).toEqual([
      "text of " + CLI_TWO,
      { from: CLI_TWO, to: CLI_TWO, moved: MOVED_MAP },
    ]);
  });
});
