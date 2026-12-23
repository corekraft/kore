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
    [
      "node /opt/kore/skills/bin/harness.mjs judge merge 12",
      "the node launch by an absolute path",
    ],
    [
      "node ../kore/skills/bin/harness.mjs judge merge 12",
      "the node launch by a ../ path",
    ],
    [
      "node --no-warnings skills/bin/harness.mjs judge merge 12",
      "the node launch with an option before the script",
    ],
    ["skills/bin/harness.mjs judge merge 12", "harness.mjs started directly"],
    [
      "./.claude/hooks/harness.sh judge merge 12",
      "harness.sh started directly",
    ],
    ["timeout 60 harness judge merge 12", "the harness command behind timeout"],
    ["nice -n 5 harness judge merge 12", "the harness command behind nice"],
    [
      "mise exec -- harness judge merge 12",
      "the harness command behind mise exec",
    ],
    ["mise x -- harness judge merge 12", "the harness command behind mise x"],
    [
      "timeout 60 env harness judge merge 12",
      "the harness command behind timeout and env",
    ],
    [
      "timeout 60 bash -c 'harness judge merge 12'",
      "the harness command behind timeout and bash -c",
    ],
    ["sh .claude/hooks/harness.sh judge merge 12", "harness.sh started by sh"],
    [
      "bash skills/bin/harness.mjs judge merge 12",
      "harness.mjs started by bash",
    ],
  ])("refuses a writer's merge written as %s", async (command) => {
    blocked(await asAgent("writer", command), "role-no-merge");
  });

  it.each([
    ["the harness command", "harness judge merge 12"],
    ["the node launch", "node skills/bin/harness.mjs judge merge 12"],
  ])("lets the judge merge by %s", async (_, command) => {
    allowed(await asAgent("judge", command));
  });

  it("lets a writer ask the harness command for help on the merge", async () => {
    allowed(await asAgent("writer", "harness judge merge --help"));
  });

  it("lets a writer run its ordinary harness commands", async () => {
    allowed(await asAgent("writer", "harness plan active"));
    allowed(await asAgent("writer", "node skills/bin/harness.mjs pr check 12"));
  });
});
