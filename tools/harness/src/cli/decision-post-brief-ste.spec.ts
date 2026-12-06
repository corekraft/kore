import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkSte, type SteFinding } from "../ste/index.js";
import { fakeContext } from "./command-support.js";
import { auditedBrief } from "./decision-post-brief.js";
import { steReport } from "./ste-commands.js";

vi.mock("../decision/index.js");
vi.mock("../flag/index.js");
vi.mock("./decision-post-dedupe.js");
vi.mock("./decision-supersessions.js");
vi.mock("../ste/index.js");
vi.mock("./ste-commands.js");

const BRIEF = "### Question\nIt was decided.\n";
const FINDING: SteFinding = {
  line: 2,
  rule: "passive-voice",
  message: "passive",
  excerpt: "It was decided.",
};

function setup() {
  const made = fakeContext();
  made.deps.stdin = () => Promise.resolve(BRIEF);
  return made;
}

beforeEach(() => {
  vi.mocked(checkSte).mockReturnValue([]);
  vi.mocked(steReport).mockReturnValue("the ste report\n");
});

describe("decision post brief: the ASD-STE100 audit", () => {
  it("runs the brief through the ASD-STE100 check and returns it unchanged", async () => {
    const made = setup();

    expect(await auditedBrief(made.context)).toBe(BRIEF);
    expect(checkSte).toHaveBeenCalledWith(BRIEF);
  });

  it("warns on stderr with each finding, and still returns the brief so it is filed", async () => {
    vi.mocked(checkSte).mockReturnValue([FINDING]);
    const made = setup();

    expect(await auditedBrief(made.context)).toBe(BRIEF);
    expect(steReport).toHaveBeenCalledWith("brief", [FINDING]);
    expect(made.err()).toContain("ASD-STE100 audit (ADR 0225), not blocking");
    expect(made.err()).toContain("the ste report");
    expect(made.out()).toBe("");
  });

  it("writes nothing when the brief passes", async () => {
    const made = setup();

    await auditedBrief(made.context);

    expect(made.err()).toBe("");
    expect(steReport).not.toHaveBeenCalled();
  });
});
