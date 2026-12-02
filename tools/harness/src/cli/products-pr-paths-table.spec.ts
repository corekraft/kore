import { describe, expect, it } from "vitest";
import { testHarness } from "../testing/index.js";
import { run } from "./cli.js";

// The command table's own cases for `products pr-paths` (#2286): the audit run through `run`, over a
// fake gh and a fake context map, the way an operator reaches it. The products apply and check cases
// live in products-commands.spec.ts.

const REPO = "corekraft/kore";

/** The context map's product table, with the markers, as the fake file system holds it. */
const TABLE = [
  "<!-- products:begin -->",
  "",
  "| Slug | Kind | Name | Items |",
  "| ---- | ---- | ---- | ----- |",
  "| images | domain | Images: supply and trust | #1565 |",
  "| none | none | No product yet | #1566 |",
  "",
  "<!-- products:end -->",
].join("\n");

/** The context map front matter, which makes the map a platform charter the audit reads. */
const MAP_FRONT_MATTER = [
  "---",
  "status: active",
  "summary: The context map.",
  "last-verified: 2026-11-30",
  "owner: platform",
  'owns: ["AGENTS.md"]',
  "---",
].join("\n");

/** A cross-domain table with one product, ship-an-app, that owns its contract paths. */
const CROSS_TABLE = [
  "<!-- cross-domain:begin -->",
  "",
  "| Slug | Result | Needs | Owns |",
  "| ---- | ------ | ----- | ---- |",
  "| ship-an-app | A real app | images | `tools/*/contracts/ship/**` |",
  "",
  "<!-- cross-domain:end -->",
].join("\n");

const IMAGES_CHARTER = [
  "---",
  "status: active",
  "summary: Images.",
  "last-verified: 2026-11-30",
  "owner: images",
  'owns: ["tools/kore/src/images/**"]',
  "---",
  "# Images",
].join("\n");

describe("products pr-paths, through the command table", () => {
  it("reports each changed path outside the product its linked issue names, with its owning domain, and exits 0", async () => {
    const h = testHarness({
      files: {
        "/repo/docs/domains/context-map.md": `${MAP_FRONT_MATTER}\n\n${TABLE}\n\n${CROSS_TABLE}`,
        "/repo/docs/domains/images/CHARTER.md": IMAGES_CHARTER,
      },
      responses: [
        {
          match: (_command, args) => args[0] === "pr" && args[1] === "view",
          result: {
            stdout: JSON.stringify({
              body: "Refs #1565\nSafety pattern: no-behaviour-change",
              files: [
                { path: "tools/kore/src/images/x.ts" },
                { path: "AGENTS.md" },
                { path: "tools/kore/contracts/loose.ts" },
              ],
            }),
          },
        },
        {
          match: (_command, args) => args[0] === "issue" && args[1] === "view",
          result: {
            stdout: JSON.stringify({ labels: [{ name: "product-images" }] }),
          },
        },
      ],
    });

    const code = await run(
      ["products", "pr-paths", "12", "--repo", REPO],
      h.deps,
    );

    expect(code).toBe(0);
    expect(h.err()).toBe("");
    expect(h.out()).toBe(
      [
        "PR #12 (issue #1565, product-images): 2 changed paths outside its owns",
        "  AGENTS.md: owned by platform",
        "  tools/kore/contracts/loose.ts: owned by no domain",
        "audit: 3 changed paths checked, 2 outside. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
  });

  it("refuses a PR number that is not digits, through the table, with the usage and exit 1", async () => {
    const h = testHarness({
      files: { "/repo/docs/domains/context-map.md": TABLE },
    });

    const code = await run(
      ["products", "pr-paths", "twelve", "--repo", REPO],
      h.deps,
    );

    expect(code).toBe(1);
    expect(h.err()).toBe(
      "Missing or invalid PR number. Run `harness products pr-paths <pr> --repo <owner/name>`.\n",
    );
  });
});
