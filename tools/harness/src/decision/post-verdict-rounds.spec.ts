import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesApproval, senderFrom } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { briefDigest, parseWriterMarker } from "./markers.js";
import { postVerdict } from "./post.js";
import { postOnce } from "./verdict-once.js";
import type { VerdictPorts } from "./verdict-ports.js";
import { parseVerdictInput } from "./verdict-input.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  carriesApproval: vi.fn(),
  senderFrom: vi.fn(),
}));
vi.mock("./verdict-input.js", () => ({ parseVerdictInput: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./post-brief.js", () => ({
  modelOf: vi.fn(() => "claude-haiku-5-5"),
  sameModelFamily: vi.fn(() => false),
}));
vi.mock("./verdict-once.js", () => ({ postOnce: vi.fn() }));
vi.mock("./verdict-rerun.js", () => ({ postOrResume: vi.fn() }));

const PORTS = {
  env: {},
  brief: () => Promise.resolve("body"),
} as unknown as VerdictPorts;
const capRound = vi.fn(() => Promise.resolve());
const OPTIONS = { issue: 10, outsideProduct: false, twoWayCheck: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseVerdictInput).mockReturnValue({
    input: { door: "one-way", counterArgument: "c", escalates: false },
  });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue({
    command: "decision post verdict",
    session: { role: "challenger", name: "c-1" },
  });
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "researcher",
    session: "r-1",
    model: "claude-sonnet-5-5",
  });
  vi.mocked(briefDigest).mockReturnValue("digest");
});

describe("postVerdict: the challenger round cap", () => {
  it("posts and records nothing when the round is refused", async () => {
    capRound.mockRejectedValueOnce(new DecisionError("two rounds already"));

    await expect(
      postVerdict(PORTS, "v", { ...OPTIONS, capRound }),
    ).rejects.toThrow("two rounds already");
    expect(capRound).toHaveBeenCalledWith(10, "digest");
    expect(postOnce).not.toHaveBeenCalled();
  });

  it("posts as before when no round cap is given", async () => {
    await postVerdict(PORTS, "v", OPTIONS);

    expect(postOnce).toHaveBeenCalled();
  });
});
