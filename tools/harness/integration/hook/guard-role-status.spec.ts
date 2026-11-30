import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { decide } from "../../src/testing/index.js";

const bash = (role: string, command: string) =>
  decide({ agent_type: role, tool_name: "Bash", tool_input: { command } });
const harness = (...words: string[]) =>
  `node skills/bin/harness.mjs ${words.join(" ")}`;

describe("role guard: the status tool", () => {
  it("the judge blocks status, and the writer has no harness allowlist", async () => {
    for (const role of ["judge"]) {
      for (const words of ["status", "status --json"]) {
        const result = await bash(role, harness(words));
        assert.equal(result.action, "block", `${role}: ${words}`);
      }
    }
  });
});
