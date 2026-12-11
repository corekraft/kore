import { describe, expect, it, vi } from "vitest";
import { headOutcomes } from "./activation-outcomes.js";
import type { Api } from "./manifest-source.js";

const HEAD = "b".repeat(40);
const IDEA = "0100-proof.md";

const proofText = [
  "---",
  "summary: proof",
  "hypothesis: a hypothesis",
  "expected-outcome: the expected result",
  "measurement: a measurement",
  "safety-pattern: feature-flagged",
  "date: 2026-12-09",
  "---",
  "",
  "# Idea 0100: proof",
  "",
  "## Outcome",
  "",
  "- Result: confirmed",
  "- Kind: verification",
  "- Source: live-run",
  "- Flag: in-cluster-ca",
  "- Environment: vps",
  "",
].join("\n");

function apiWith(listing: string, files: Record<string, string>): Api {
  return vi.fn(async (args: readonly string[]) => {
    const endpoint = args.find((arg) => arg.startsWith("repos/")) ?? "";
    if (endpoint.includes("/contents/docs/ideas?ref=")) {
      return listing;
    }
    const path = /contents\/docs\/ideas\/([^?]+)\?ref=/.exec(endpoint)?.[1];
    const text = path === undefined ? undefined : files[path];
    if (text === undefined) {
      throw new Error("gh api failed: gh: Not Found (HTTP 404)");
    }
    return text;
  });
}

describe("headOutcomes lists the idea records of the head", () => {
  it("lists only idea files and parses each one from the head", async () => {
    const api = apiWith(`${IDEA}\nREADME.md\n`, { [IDEA]: proofText });
    const outcomes = headOutcomes(api, "corekraft/kore", HEAD);
    const records = await outcomes.list();
    expect(records.map((r) => r.path)).toEqual([`docs/ideas/${IDEA}`]);
    expect(await outcomes.source(records[0]!)).toBe(proofText);
  });

  it("refuses a record it cannot parse, rather than skipping it", async () => {
    const api = apiWith(IDEA, { [IDEA]: "no frontmatter here" });
    await expect(
      headOutcomes(api, "corekraft/kore", HEAD).list(),
    ).rejects.toThrow(/frontmatter/);
  });

  it("refuses when the head's idea listing cannot be read", async () => {
    const api: Api = vi.fn(async () => {
      throw new Error("gh api failed: HTTP 500");
    });
    await expect(
      headOutcomes(api, "corekraft/kore", HEAD).list(),
    ).rejects.toThrow(/HTTP 500/);
  });
});
