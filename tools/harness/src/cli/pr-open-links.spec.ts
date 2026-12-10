import { describe, expect, it } from "vitest";
import { linkPathsOf } from "./pr-open-links.js";

describe("linkPathsOf reads the repository path each link in a PR body names", () => {
  it("reads a relative link's path, without its anchor or query", () => {
    const body =
      "See [the decision](docs/decisions/0204-code.md#decision) and [the index](docs/index.md?plain=1).";
    expect(linkPathsOf(body)).toEqual([
      "docs/decisions/0204-code.md",
      "docs/index.md",
    ]);
  });

  it("reads a link's target and ignores its quoted title", () => {
    expect(
      linkPathsOf('[plan](infra/plans/14-test-tiers.md "Test tiers")'),
    ).toEqual(["infra/plans/14-test-tiers.md"]);
  });

  it("skips external links, bare URLs and links that name only an anchor", () => {
    const body =
      "[site](https://example.com/a.md) [mail](mailto:a@example.com) [here](#summary) https://example.com/b.md";
    expect(linkPathsOf(body)).toEqual([]);
  });

  it("reads no link inside a code span or a fenced code block", () => {
    const body = [
      "Write `[link](docs/not-read.md)` as text.",
      "```",
      "[block](docs/also-not-read.md)",
      "```",
    ].join("\n");
    expect(linkPathsOf(body)).toEqual([]);
  });

  it("keeps a link that climbs out of the repository, so the reference gate can refuse it", () => {
    expect(linkPathsOf("[decision](../../docs/decisions/x.md)")).toEqual([
      "../../docs/decisions/x.md",
    ]);
  });

  it("reads a link with a leading slash as a path from the repository root", () => {
    expect(linkPathsOf("[index](/docs/index.md)")).toEqual(["docs/index.md"]);
  });
});
