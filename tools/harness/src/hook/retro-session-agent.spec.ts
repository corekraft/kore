import { describe, expect, it } from "vitest";
import { SessionAnalysis } from "./retro-session.js";
import { parseTranscript } from "./retro-transcript.js";

const AGENT_SETTING = JSON.stringify({
  type: "agent-setting",
  agentSetting: "principles-review",
});

const LAUNCH_PROMPT = JSON.stringify({
  type: "user",
  message: {
    role: "user",
    content:
      "Re-review PR 1 (gh pr diff 1) at its latest head. Prior findings: stop on a wrong id.",
  },
});

const CORRECTION = JSON.stringify({
  type: "user",
  message: { role: "user", content: "no, stop, that is wrong again" },
});

const WRITER_PROMPT = JSON.stringify({
  type: "user",
  message: {
    role: "user",
    content:
      "You are the writer for GitHub issue #2102. Do not merge. If the check is red, stop and send the lead a note with hc send lead, not a new branch.",
  },
});

const transcript = (...lines: string[]) =>
  parseTranscript("session", lines.join("\n"));

const countedLines = (found: SessionAnalysis): number[] => [
  ...new Set(found.phrases.map(({ line }) => line)),
];

const FLAG_ON = { launchPromptExclusion: true };
const FLAG_OFF = { launchPromptExclusion: false };

describe("session analysis: a launch prompt after an agent-setting record", () => {
  it("with the flag on, counts only the corrections a person types after the launch prompt", () => {
    const found = new SessionAnalysis(
      transcript(AGENT_SETTING, LAUNCH_PROMPT, CORRECTION),
      FLAG_ON,
    );
    expect(countedLines(found)).toEqual([3]);
  });

  it("with the flag off, still counts the words of the launch prompt", () => {
    const found = new SessionAnalysis(
      transcript(AGENT_SETTING, LAUNCH_PROMPT, CORRECTION),
      FLAG_OFF,
    );
    expect(countedLines(found)).toEqual([2, 3]);
  });

  it("with the flag on, counts the first typed message when no agent-setting record comes before it", () => {
    const found = new SessionAnalysis(
      transcript(LAUNCH_PROMPT, CORRECTION),
      FLAG_ON,
    );
    expect(countedLines(found)).toEqual([1, 2]);
  });

  it("with the flag on, treats an agent-setting record with no name as no record", () => {
    const unnamed = JSON.stringify({
      type: "agent-setting",
      agentSetting: "",
    });
    const found = new SessionAnalysis(
      transcript(unnamed, LAUNCH_PROMPT, CORRECTION),
      FLAG_ON,
    );
    expect(countedLines(found)).toEqual([2, 3]);
  });

  it("with the flag on, does not count a writer's launch prompt from a real-shaped transcript", () => {
    const found = new SessionAnalysis(
      transcript(AGENT_SETTING, WRITER_PROMPT),
      FLAG_ON,
    );
    expect(found.phrases).toEqual([]);
  });

  it("with the flag off, counts the writer's launch prompt from the same transcript", () => {
    const found = new SessionAnalysis(
      transcript(AGENT_SETTING, WRITER_PROMPT),
      FLAG_OFF,
    );
    expect(countedLines(found)).toEqual([2]);
  });
});
