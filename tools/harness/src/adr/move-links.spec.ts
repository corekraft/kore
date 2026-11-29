// The link rewrite of a domain move: every Markdown link to a moved ADR, and every relative link inside a moved ADR, resolves after the move (#2315).
// ADR: 0193

import { describe, expect, it } from "vitest";
import { rewriteLinks } from "./move-links.js";

const OLD = "docs/decisions/0002-second.md";
const NEW = "docs/domains/cli/decisions/0002-second.md";
const MOVED = new Map([[OLD, NEW]]);

const rows = (...lines: string[]): string => lines.join("\n");

/** Rewrites a file that stays where it is. */
const inPlace = (path: string, text: string): string =>
  rewriteLinks(text, { from: path, to: path, moved: MOVED });

describe("rewriteLinks: a file that stays where it is", () => {
  it("points an inline link to a moved ADR at its new path, from the file's own folder", () => {
    expect(
      inPlace("docs/guide.md", "See [ADR 2](decisions/0002-second.md) now."),
    ).toBe("See [ADR 2](domains/cli/decisions/0002-second.md) now.");
  });

  it("keeps the anchor and the title of a rewritten link", () => {
    expect(
      inPlace(
        "infra/plans/1-plan.md",
        '[why](../../docs/decisions/0002-second.md#context "the reason")',
      ),
    ).toBe(
      '[why](../../docs/domains/cli/decisions/0002-second.md#context "the reason")',
    );
  });

  it("points a reference definition at the moved ADR's new path", () => {
    expect(
      inPlace(
        "AGENTS.md",
        rows(
          "Read [the ADR][two].",
          "",
          "[two]: docs/decisions/0002-second.md",
        ),
      ),
    ).toBe(
      rows(
        "Read [the ADR][two].",
        "",
        "[two]: docs/domains/cli/decisions/0002-second.md",
      ),
    );
  });

  it("rewrites a link written with ./ and every link on one line", () => {
    expect(
      inPlace(
        "docs/decisions/0001-first.md",
        "[a](./0002-second.md) and [b](0002-second.md#decision)",
      ),
    ).toBe(
      "[a](../domains/cli/decisions/0002-second.md) and [b](../domains/cli/decisions/0002-second.md#decision)",
    );
  });
});

describe("rewriteLinks: path labels and front matter of a file that stays", () => {
  it("names the new path in a label that shows the old one, as an index entry does", () => {
    expect(
      inPlace(
        "docs/index.md",
        "- [`docs/decisions/0002-second.md`](decisions/0002-second.md) — second.",
      ),
    ).toBe(
      "- [`docs/domains/cli/decisions/0002-second.md`](domains/cli/decisions/0002-second.md) — second.",
    );
  });

  it("points superseded-by in the front matter at the moved ADR", () => {
    expect(
      inPlace(
        "docs/decisions/0001-first.md",
        rows("---", "status: superseded", `superseded-by: ${OLD}`, "---", ""),
      ),
    ).toBe(
      rows("---", "status: superseded", `superseded-by: ${NEW}`, "---", ""),
    );
  });
});

describe("rewriteLinks: what a file that stays keeps as written", () => {
  it("leaves links to files that did not move, external links and anchors exactly as written", () => {
    const text = rows(
      "[one](decisions/0001-first.md) [web](https://example.com/decisions/0002-second.md)",
      "[here](#decisions) [plan](../infra/plans/1-plan.md)",
      "[ref]: decisions/0003-third.md",
    );
    expect(inPlace("docs/guide.md", text)).toBe(text);
  });

  it("leaves a link that only names the old path from another folder", () => {
    const text = "[not it](decisions/0002-second.md)";
    expect(inPlace("infra/plans/1-plan.md", text)).toBe(text);
  });

  it("leaves links in fenced code blocks and inline code alone", () => {
    const text = rows(
      "```md",
      "[a](decisions/0002-second.md)",
      "```",
      "Write `[a](decisions/0002-second.md)` like this.",
    );
    expect(inPlace("docs/guide.md", text)).toBe(text);
  });
});

describe("rewriteLinks: a moved ADR", () => {
  const move = (text: string): string =>
    rewriteLinks(text, { from: OLD, to: NEW, moved: MOVED });

  it("rebases a relative link from its old folder to the new one", () => {
    expect(
      move(
        "Source: [plan 18](../../infra/plans/18-lanes.md#step-5-domain-documents-move)",
      ),
    ).toBe(
      "Source: [plan 18](../../../../infra/plans/18-lanes.md#step-5-domain-documents-move)",
    );
  });

  it("points a link to an ADR that stayed at the root back at docs/decisions", () => {
    expect(move("[ADR 1](0001-first.md) [index][i]\n[i]: ../index.md")).toBe(
      "[ADR 1](../../../decisions/0001-first.md) [index][i]\n[i]: ../../../index.md",
    );
  });

  it("points a link to another moved ADR at the same domain folder", () => {
    expect(
      rewriteLinks("[two](0002-second.md#x)", {
        from: "docs/decisions/0004-fourth.md",
        to: "docs/domains/cli/decisions/0004-fourth.md",
        moved: MOVED,
      }),
    ).toBe("[two](0002-second.md#x)");
  });

  it("keeps an anchor-only link, which names the file itself", () => {
    expect(move("[up](#context)")).toBe("[up](#context)");
  });

  it("keeps a link that leaves the repository rather than guess where it goes", () => {
    const text = "[out](../../../../../outside.md)";
    expect(move(text)).toBe(text);
  });
});
