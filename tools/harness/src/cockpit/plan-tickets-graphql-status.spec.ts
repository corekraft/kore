import { describe, expect, it } from "vitest";
import {
  GITHUB_FAILED_FIX,
  RATE_LIMIT_FIX,
  statusFix,
  TOKEN_FIX,
  UNKNOWN_ANSWER_FIX,
} from "./plan-tickets-graphql.js";

const CASES: [number, string][] = [
  [401, TOKEN_FIX],
  [403, TOKEN_FIX],
  [429, RATE_LIMIT_FIX],
  [500, GITHUB_FAILED_FIX],
  [502, GITHUB_FAILED_FIX],
  [404, UNKNOWN_ANSWER_FIX],
];

describe("statusFix gives the read fix of each HTTP status", () => {
  it.each(CASES)("gives the fix for status %i", (status, fix) => {
    expect(statusFix(status)).toBe(fix);
  });
});
