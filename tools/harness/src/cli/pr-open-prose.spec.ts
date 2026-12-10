import { describe, expect, it } from "vitest";
import { proseOf } from "./pr-open-prose.js";

describe("proseOf keeps the lines a PR body reads as prose", () => {
  it("drops every line inside a fenced code block", () => {
    const body = ["Before.", "```", "`platform-dns`", "```", "After."].join(
      "\n",
    );
    expect(proseOf(body)).toEqual(["Before.", "After."]);
  });

  it("closes a fence only with the marker that opened it", () => {
    const body = ["~~~", "```", "still inside", "~~~", "outside"].join("\n");
    expect(proseOf(body)).toEqual(["outside"]);
  });

  it("keeps the code spans on a prose line, for the readers to take", () => {
    expect(proseOf("Set `platform-dns` first.")).toEqual([
      "Set `platform-dns` first.",
    ]);
  });
});
