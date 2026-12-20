import { expect, test } from "vitest";
import { createBeat } from "./backup-request-watch-beat.js";

const readyLimitMilliseconds = 120_000;
const liveLimitMilliseconds = 300_000;

test("is within no limit before the first beat", () => {
  const beat = createBeat(() => 0);

  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(false);
  expect(beat.beatWithin(liveLimitMilliseconds)).toBe(false);
});

test("is within a limit right after a beat", () => {
  let now = 1_000;
  const beat = createBeat(() => now);

  beat.beat();

  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(true);
});

test("is within a limit at exactly the limit, and not one millisecond past it", () => {
  let now = 0;
  const beat = createBeat(() => now);
  beat.beat();

  now = readyLimitMilliseconds;
  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(true);

  now = readyLimitMilliseconds + 1;
  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(false);
});

test("keeps the live limit after the ready limit has passed", () => {
  let now = 0;
  const beat = createBeat(() => now);
  beat.beat();

  now = readyLimitMilliseconds + 1;

  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(false);
  expect(beat.beatWithin(liveLimitMilliseconds)).toBe(true);
});

test("measures the age from the latest beat, so a new beat brings both limits back", () => {
  let now = 0;
  const beat = createBeat(() => now);
  beat.beat();
  now = liveLimitMilliseconds + 1;
  expect(beat.beatWithin(liveLimitMilliseconds)).toBe(false);

  beat.beat();

  expect(beat.beatWithin(readyLimitMilliseconds)).toBe(true);
  expect(beat.beatWithin(liveLimitMilliseconds)).toBe(true);
});
