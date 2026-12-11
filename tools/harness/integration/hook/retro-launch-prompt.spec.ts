import { describe, expect, it } from "vitest";
import { parseTranscript } from "../../src/testing/index.js";
import { SessionAnalysis } from "../../src/hook/retro-session.js";

const AGENT_SETTING = JSON.stringify({
  type: "agent-setting",
  agentSetting: "principles-review",
});

const userLine = (content: string) =>
  JSON.stringify({ type: "user", message: { role: "user", content } });

const LAUNCH_PROMPT = userLine(
  "Re-review PR 1 (gh pr diff 1) at its latest head. Prior findings: stop on a wrong id.",
);

const CORRECTION = userLine("no, stop, that is wrong again");

const WRITER_PROMPT = userLine(
  "You are the writer for GitHub issue #2102. Do not merge. If the check is red, stop and send the lead a note.",
);

const countedLines = (
  text: string,
  launchPromptExclusion: boolean,
): number[] => {
  const found = new SessionAnalysis(parseTranscript("session", text), {
    launchPromptExclusion,
  });
  return [...new Set(found.phrases.map(({ line }) => line))];
};

describe("retro scan on a real transcript: a launch prompt after an agent-setting record", () => {
  it("with the flag on, counts only the correction after the launch prompt", () => {
    const text = [AGENT_SETTING, LAUNCH_PROMPT, CORRECTION].join("\n");
    expect(countedLines(text, true)).toEqual([3]);
  });

  it("with the flag off, counts the launch prompt too", () => {
    const text = [AGENT_SETTING, LAUNCH_PROMPT, CORRECTION].join("\n");
    expect(countedLines(text, false)).toEqual([2, 3]);
  });

  it("with the flag on, does not count a writer's launch prompt", () => {
    const text = [AGENT_SETTING, WRITER_PROMPT].join("\n");
    expect(countedLines(text, true)).toEqual([]);
  });

  it("with the flag on, counts the launch prompt when no agent-setting record precedes it", () => {
    const text = [LAUNCH_PROMPT, CORRECTION].join("\n");
    expect(countedLines(text, true)).toEqual([1, 2]);
  });
});
