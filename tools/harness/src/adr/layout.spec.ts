// The ADR folders and the error class every ADR command refuses with (ADR 0193).
// ADR: 0193

import { describe, expect, it } from "vitest";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";

describe("the ADR folders", () => {
  it("name the platform-wide decisions folder and the folder that holds each domain's, relative to the repository root", () => {
    expect(DECISIONS).toBe("docs/decisions");
    expect(DOMAINS).toBe("docs/domains");
  });
});

describe("AdrError", () => {
  it("carries the message it was given, so the command prints the fix as written", () => {
    const error = new AdrError("fix the number and retry");
    expect(error).toBeInstanceOf(AdrError);
    expect(error.message).toBe("fix the number and retry");
  });
});
