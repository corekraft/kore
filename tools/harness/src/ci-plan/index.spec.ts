import { describe, expect, it } from "vitest";
import { KOTLIN_APPS, plan } from "./index.js";

describe("the ci-plan barrel gives the plan and its app list", () => {
  it("names the session mapper job and plans the Grants job with the job of a shared reader", () => {
    expect(KOTLIN_APPS).toContain("session-mapper");
    expect(plan(["apps/grants/openapi/grants.openapi.json"])).toEqual([
      { kind: "kotlin", app: "agent-runtime" },
      { kind: "kotlin", app: "grants" },
    ]);
  });
});
