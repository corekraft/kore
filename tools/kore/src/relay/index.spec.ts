import { expect, test } from "vitest";
import { buildPacket, HANDOFF_BLOCK_TITLE } from "./index.js";

test("a caller outside the folder reaches the finish of a slice from the barrel", async () => {
  expect(Object.keys(await import("./index.js"))).toContain("finishSlice");
});

test("a caller outside the folder gets the packet and its handoff block title from the barrel", () => {
  const packet = buildPacket({
    goalBrief: "The goal.",
    slice: { title: "Build", text: "The text." },
    blockers: [{ title: "Print", handoff: "Done." }],
  });

  expect(packet).toContain("The goal.");
  expect(packet).toContain("The text.");
  expect(packet).toContain(HANDOFF_BLOCK_TITLE);
});
