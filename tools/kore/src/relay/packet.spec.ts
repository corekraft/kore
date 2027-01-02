import { expect, test } from "vitest";
import { buildPacket, HANDOFF_BLOCK_TITLE } from "./packet.js";

const LINE_BREAK = /\r\n|\r|\n/;

const goalBrief = "The goal is a relay that prints the packet of each slice.";
const slice = {
  title: "Build a packet",
  text: "Join the goal brief, the slice and the handoffs.",
};

test("a slice with two blockers gives a packet with both handoffs", () => {
  const packet = buildPacket({
    goalBrief,
    slice,
    blockers: [
      { title: "Print the next slice", handoff: "The printer is done." },
      { title: "Keep a handoff", handoff: "The handoff store is done." },
    ],
  });

  expect(packet).toContain("The printer is done.");
  expect(packet).toContain("The handoff store is done.");
  expect(packet.split(HANDOFF_BLOCK_TITLE)).toHaveLength(3);
});

test("a slice with no blocker shows no handoff block", () => {
  const packet = buildPacket({ goalBrief, slice, blockers: [] });

  expect(packet).toContain(goalBrief);
  expect(packet).toContain(slice.text);
  expect(packet).not.toContain(HANDOFF_BLOCK_TITLE);
});

test("a handoff line that looks like a section stays inside its block", () => {
  const packet = buildPacket({
    goalBrief,
    slice,
    blockers: [
      {
        title: "Print the next slice",
        handoff: "Done.\n## Slice: false",
      },
    ],
  });

  expect(packet.split(LINE_BREAK)).not.toContain("## Slice: false");
  expect(packet).toContain("> ## Slice: false");
  expect(packet).toContain('> From the slice "Print the next slice":');
});

test("a lone carriage return breaks a handoff line, so the line stays inside its block", () => {
  const packet = buildPacket({
    goalBrief,
    slice,
    blockers: [{ title: "Print the next slice", handoff: "ok\r## Slice: false" }],
  });

  expect(packet.split(LINE_BREAK)).not.toContain("## Slice: false");
  expect(packet).toContain("> ## Slice: false");
});

test("the packet gives the goal brief, then the slice, then each handoff", () => {
  const packet = buildPacket({
    goalBrief,
    slice,
    blockers: [{ title: "Print the next slice", handoff: "The printer is done." }],
  });

  const briefAt = packet.indexOf(goalBrief);
  const sliceAt = packet.indexOf(slice.text);
  const handoffAt = packet.indexOf(HANDOFF_BLOCK_TITLE);
  const handoffTextAt = packet.indexOf("The printer is done.");

  expect(briefAt).toBeLessThan(sliceAt);
  expect(sliceAt).toBeLessThan(handoffAt);
  expect(handoffAt).toBeLessThan(handoffTextAt);
});
