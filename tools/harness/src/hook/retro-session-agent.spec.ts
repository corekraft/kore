import { beforeEach, describe, expect, it, vi } from "vitest";
import { bareSends } from "./retro-bare.js";
import {
  blocksOf,
  humanText,
  isAgentSetting,
  isOrchestratorBrief,
  phrasesOf,
  readsAsCorrection,
  ownWords,
  briefSessionName,
  callSignature,
  type Transcript,
  type TranscriptEvent,
} from "./retro-transcript.js";
import { SessionAnalysis } from "./retro-session.js";

vi.mock("./retro-transcript.js");
vi.mock("./retro-bare.js");

const LAUNCH_PROMPT =
  "Re-review PR 1 (gh pr diff 1) at its latest head. Prior findings: stop on a wrong id.";
const CORRECTION = "no, stop, that is wrong again";
const WRITER_PROMPT =
  "You are the writer for GitHub issue #2102. Do not merge. If the check is red, stop and send the lead a note.";

const agentSetting = (line: number): TranscriptEvent => ({
  line,
  type: "agent-setting",
  agentSetting: "principles-review",
});

const typed = (line: number, text: string): TranscriptEvent => ({
  line,
  type: "user",
  message: { content: text },
});

const session = (events: TranscriptEvent[]): Transcript => ({
  id: "s",
  events,
  skipped: 0,
});

const FLAG_ON = { launchPromptExclusion: true };
const FLAG_OFF = { launchPromptExclusion: false };

beforeEach(() => {
  vi.mocked(blocksOf).mockImplementation((event) =>
    Array.isArray(event.message?.content) ? event.message.content : [],
  );
  vi.mocked(bareSends).mockReturnValue([]);
  vi.mocked(callSignature).mockReturnValue("");
  vi.mocked(briefSessionName).mockReturnValue(undefined);
  vi.mocked(ownWords).mockImplementation((text: string) => text);
  vi.mocked(phrasesOf).mockImplementation((text: string) => [text]);
  vi.mocked(readsAsCorrection).mockReturnValue(true);
  vi.mocked(isOrchestratorBrief).mockReturnValue(false);
  vi.mocked(isAgentSetting).mockImplementation(
    (event) => event.type === "agent-setting" && Boolean(event.agentSetting),
  );
  vi.mocked(humanText).mockImplementation((event) =>
    typeof event.message?.content === "string" ? event.message.content : null,
  );
});

describe("session analysis: a launch prompt after an agent-setting record", () => {
  it("with the flag on, counts only the correction a person types after the launch prompt", () => {
    const found = new SessionAnalysis(
      session([agentSetting(1), typed(2, LAUNCH_PROMPT), typed(3, CORRECTION)]),
      FLAG_ON,
    );
    expect(found.phrases).toEqual([{ phrase: CORRECTION, line: 3 }]);
  });

  it("with the flag off, still counts the words of the launch prompt", () => {
    const found = new SessionAnalysis(
      session([agentSetting(1), typed(2, LAUNCH_PROMPT), typed(3, CORRECTION)]),
      FLAG_OFF,
    );
    expect(found.phrases).toEqual([
      { phrase: LAUNCH_PROMPT, line: 2 },
      { phrase: CORRECTION, line: 3 },
    ]);
  });

  it("with the flag on, counts the first typed message when no agent-setting record comes before it", () => {
    const found = new SessionAnalysis(
      session([typed(1, LAUNCH_PROMPT), typed(2, CORRECTION)]),
      FLAG_ON,
    );
    expect(found.phrases).toEqual([
      { phrase: LAUNCH_PROMPT, line: 1 },
      { phrase: CORRECTION, line: 2 },
    ]);
  });

  it("with the flag on, treats an agent-setting record with no name as no record", () => {
    const unnamed: TranscriptEvent = {
      line: 1,
      type: "agent-setting",
      agentSetting: "",
    };
    const found = new SessionAnalysis(
      session([unnamed, typed(2, LAUNCH_PROMPT), typed(3, CORRECTION)]),
      FLAG_ON,
    );
    expect(found.phrases).toEqual([
      { phrase: LAUNCH_PROMPT, line: 2 },
      { phrase: CORRECTION, line: 3 },
    ]);
  });

  it("with the flag on, does not count a writer's launch prompt", () => {
    const found = new SessionAnalysis(
      session([agentSetting(1), typed(2, WRITER_PROMPT)]),
      FLAG_ON,
    );
    expect(found.phrases).toEqual([]);
  });

  it("with the flag off, counts a writer's launch prompt", () => {
    const found = new SessionAnalysis(
      session([agentSetting(1), typed(2, WRITER_PROMPT)]),
      FLAG_OFF,
    );
    expect(found.phrases).toEqual([{ phrase: WRITER_PROMPT, line: 2 }]);
  });
});
