import { describe, it } from "vitest";
import { allowed, blocked, decide } from "../../src/testing/index.js";

const asAgent = (agent_type: string, command: string) =>
  decide({ tool_name: "Bash", tool_input: { command }, agent_type });

describe("the merge guard judges the harness command by its name, as it judges the node launch", () => {
  it.each([
    ["harness judge merge 12", "the harness command"],
    ["harness judge approve 12", "the harness command"],
    [
      "harness judge send-back 12 --reason r --category c",
      "the harness command",
    ],
    [
      "harness plan active && harness judge merge 12",
      "the harness command after another command",
    ],
    ["node skills/bin/harness.mjs judge merge 12", "the node launch"],
  ])("refuses a writer's merge written as %s", async (command) => {
    blocked(await asAgent("writer", command), "role-no-merge");
  });

  it("lets the judge merge by the harness command", async () => {
    allowed(await asAgent("judge", "harness judge merge 12"));
  });

  it("lets a writer ask the harness command for help on the merge", async () => {
    allowed(await asAgent("writer", "harness judge merge --help"));
  });

  it("lets a writer run its ordinary harness commands", async () => {
    allowed(await asAgent("writer", "harness plan active"));
    allowed(await asAgent("writer", "node skills/bin/harness.mjs pr check 12"));
  });
});
