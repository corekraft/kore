import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const writer = readFileSync(join(ROOT, ".claude/agents/writer.md"), "utf8");

const profileRows = writer
  .split("\n")
  .filter((line) => line.startsWith("| ") && !line.startsWith("| Profile"));
const row = (name: string) =>
  profileRows.find((line) => line.startsWith(`| ${name} |`)) ?? "";

describe("the evidence profiles in the writer prompt", () => {
  it("lists every profile in one table, in order, with the decision and live-proof profiles named", () => {
    expect(profileRows.map((line) => line.split("|")[1]?.trim())).toEqual([
      "Docs-only",
      "Code",
      "Contract",
      "Decision",
      "Live proof",
      "Activation",
    ]);
  });

  it("no longer lists shape:contract under the code profile", () => {
    expect(row("Code")).toContain("`shape:impl`");
    expect(row("Code")).not.toContain("shape:contract");
  });

  it("gives a shape:contract PR its own contract profile, which renders its overlays at the merge base and the head", () => {
    expect(row("Contract")).toContain("`shape:contract`");
    expect(row("Contract")).toContain("at the merge base and at the head");
    expect(row("Contract")).toContain("byte-identical");
  });

  it("tells a writer to build the kore CLI, or pr evidence refuses a contract before anything runs", () => {
    expect(row("Contract")).toContain("npm --prefix tools/kore run build");
    expect(row("Contract")).toContain(
      "or `pr evidence` refuses before anything runs",
    );
  });
});
