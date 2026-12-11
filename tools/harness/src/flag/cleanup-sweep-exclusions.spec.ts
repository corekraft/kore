import { describe, expect, it } from "vitest";
import { CLEANUP_EXCLUSIONS } from "./cleanup-sweep-exclusions.js";

describe("cleanup sweep exclusion list", () => {
  it("names the ticket that removes orchestrate tick for orchestrator-tick", () => {
    const entry = CLEANUP_EXCLUSIONS.find(
      (item) => item.flag === "orchestrator-tick",
    );
    expect(entry).toEqual({
      flag: "orchestrator-tick",
      title: "Remove orchestrate tick and the orchestrator domain",
      url: "https://github.com/corekraft/kore/issues/2668",
    });
  });

  it("gives no entry for a flag that is not in the list", () => {
    const entry = CLEANUP_EXCLUSIONS.find(
      (item) => item.flag === "flag-not-in-the-list",
    );
    expect(entry).toBeUndefined();
  });
});
