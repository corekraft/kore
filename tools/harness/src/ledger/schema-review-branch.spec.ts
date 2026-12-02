import { expect, it } from "vitest";
import { parseEvent } from "./schema.js";
it("records a branch review keyed by its full head without inventing a PR number", () => {
  const event = {
    source: "claude",
    kind: "review.run",
    occurredAt: "2026-12-01T00:00:00.000Z",
    label: `branch:${"a".repeat(40)}`,
    stage: "review",
    findings: 0,
  };
  expect(parseEvent(event, "input")).toEqual({ ok: true, event });
});
