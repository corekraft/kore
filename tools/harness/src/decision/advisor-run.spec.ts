import { beforeEach, describe, expect, it, vi } from "vitest";
import { advisorBriefOf, challengerBriefOf } from "./advisor-brief.js";
import { advisorStep } from "./advisor-plan.js";
import { runAdvisors } from "./advisor-run.js";
import {
  LATER,
  ADVISE,
  CHALLENGE,
  SONNET,
  due,
  result,
  portsWith,
  ended,
} from "./advisor-run-support.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";

vi.mock("./advisor-brief.js", () => ({
  advisorBriefOf: vi.fn(),
  challengerBriefOf: vi.fn(),
}));
vi.mock("./advisor-plan.js", () => ({
  advisorStep: vi.fn(),
  CHALLENGER_MODELS: ["claude-sonnet-5-5", "claude-haiku-5-5"],
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(briefDigest).mockReturnValue("abcdef0123456789");
  vi.mocked(advisorStep).mockReturnValue({ kind: "advisor" });
  vi.mocked(advisorBriefOf).mockReturnValue("advisor brief");
  vi.mocked(challengerBriefOf).mockReturnValue("challenger brief");
});

describe("what a run starts", () => {
  it("starts one advisor for an advisor line", async () => {
    const ports = portsWith();

    const lines = await runAdvisors(ports, [due()], [result()]);

    expect(ports.start).toHaveBeenCalledTimes(1);
    const request = ports.start.mock.calls[0]?.[0];
    expect(request).toMatchObject({ name: ADVISE, role: "advisor", issue: 12 });
    expect(request?.model).toBeUndefined();
    expect(request?.brief).toBe("advisor brief");
    expect(advisorBriefOf).toHaveBeenCalledWith(12, "architecture");
    expect(lines).toEqual([{ text: `#12 started ${ADVISE}`, failed: false }]);
    expect(ports.comment).not.toHaveBeenCalled();
  });

  it("starts the challenger on the model the plan names, and no advisor", async () => {
    vi.mocked(advisorStep).mockReturnValue({
      kind: "challenger",
      model: SONNET,
    });
    const ports = portsWith();

    await runAdvisors(ports, [due()], [result("advisor-challenger")]);

    expect(ports.start).toHaveBeenCalledTimes(1);
    const request = ports.start.mock.calls[0]?.[0];
    expect(request).toMatchObject({
      name: CHALLENGE,
      role: "challenger",
      model: SONNET,
    });
    expect(request?.brief).toBe("challenger brief");
  });

  it.each(["one-way", "none", "defaulted", "would-default"] as const)(
    "starts nothing for a brief reported %s",
    async (action) => {
      const ports = portsWith();
      expect(await runAdvisors(ports, [due()], [result(action)])).toEqual([]);
      expect(ports.start).not.toHaveBeenCalled();
      expect(ports.state).not.toHaveBeenCalled();
    },
  );

  it("starts at most two sessions in one run", async () => {
    const ports = portsWith();
    const lines = await runAdvisors(
      ports,
      [due(12), due(13), due(14)],
      [result("advisor", 12), result("advisor", 13), result("advisor", 14)],
    );
    expect(ports.start).toHaveBeenCalledTimes(2);
    expect(lines[2]?.text).toBe("#14 waits: this run has started 2 sessions");
  });

  it("starts nothing on a busy host, writes nothing on the brief, and is no failure", async () => {
    const ports = portsWith();
    ports.refusal.mockResolvedValue("the load is 25.00, above 14");
    expect(await runAdvisors(ports, [due()], [result()])).toEqual([
      { text: "#12 waits: the load is 25.00, above 14", failed: false },
    ]);
    expect(ports.start).not.toHaveBeenCalled();
    expect(ports.comment).not.toHaveBeenCalled();
  });
});

describe("what the plan reads from a brief", () => {
  it("counts the models of verdicts on this brief's current text that its author did not give", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue({
      model: "m-author",
    } as never);
    vi.mocked(parseVerdict).mockImplementation((body) => {
      const [session, model, brief, digest] = body.split("|");
      return model === undefined
        ? undefined
        : ({
            writer: { session, model },
            verdict: { brief: Number(brief), digest },
          } as never);
    });
    const now = "abcdef0123456789";
    const verdicts = [
      `a|counted|12|${now}`,
      `writer|own|12|${now}`,
      `b|other-brief|9|${now}`,
      "c|old-text|12|old",
      "unreadable",
    ];

    await runAdvisors(
      portsWith(),
      [
        due(12, [], {
          verdicts,
          carried: { from: 9, verdicts: [], spent: true },
        }),
      ],
      [result("advisor-challenger")],
    );

    expect(advisorStep).toHaveBeenCalledWith({
      needsChallengers: true,
      authorModel: "m-author",
      verdictModels: ["counted"],
      spent: true,
    });
  });
});

describe("one session for each brief text", () => {
  it("waits for a session that still runs", async () => {
    const ports = portsWith({ [ADVISE]: { kind: "running" } });
    expect(await runAdvisors(ports, [due()], [result()])).toEqual([
      { text: `#12 waits for ${ADVISE}`, failed: false },
    ]);
    expect(ports.start).not.toHaveBeenCalled();
  });

  it("waits one run when a session ended after the comments were read", async () => {
    const ports = portsWith({ [ADVISE]: ended("done", LATER) });
    expect((await runAdvisors(ports, [due()], [result()]))[0]?.text).toBe(
      `#12 waits for ${ADVISE}`,
    );
    expect(ports.start).not.toHaveBeenCalled();
  });

  it.each(["done", "failed"] as const)(
    "tries one more advisor when the first ended %s with no decision",
    async (outcome) => {
      const ports = portsWith({ [ADVISE]: ended(outcome) });
      await runAdvisors(ports, [due()], [result()]);
      expect(ports.start.mock.calls[0]?.[0].name).toBe(`${ADVISE}-retry`);
    },
  );

  it("hands the brief to the owner when the second try fails too", async () => {
    const ports = portsWith({
      [ADVISE]: ended("failed"),
      [`${ADVISE}-retry`]: ended("failed"),
    });
    await runAdvisors(ports, [due()], [result()]);
    expect(ports.start).not.toHaveBeenCalled();
    expect(ports.comment.mock.calls[0]?.[1]).toContain("why it ended");
    expect(ports.label).toHaveBeenCalledWith(12);
  });

  it("hands the brief to the owner at once, with the reason, when the advisor reports blocked", async () => {
    const ports = portsWith({ [ADVISE]: ended("blocked") });
    const lines = await runAdvisors(ports, [due()], [result()]);
    expect(ports.start).not.toHaveBeenCalled();
    expect(ports.comment.mock.calls[0]?.[1]).toContain("> why it ended");
    expect(ports.label).toHaveBeenCalledWith(12);
    expect(ports.close).not.toHaveBeenCalled();
    expect(lines).toEqual([{ text: "#12 handed to the owner", failed: false }]);
  });

  it("tries one more challenger when the first reports blocked", async () => {
    vi.mocked(advisorStep).mockReturnValue({
      kind: "challenger",
      model: SONNET,
    });
    const ports = portsWith({ [CHALLENGE]: ended("blocked") });
    await runAdvisors(ports, [due()], [result("advisor-challenger")]);
    expect(ports.start.mock.calls[0]?.[0].name).toBe(`${CHALLENGE}-retry`);
    expect(ports.label).not.toHaveBeenCalled();
  });

  it("hands the brief over when the plan says so", async () => {
    vi.mocked(advisorStep).mockReturnValue({
      kind: "hand-over",
      reason: "no model",
    });
    const ports = portsWith();
    await runAdvisors(ports, [due()], [result("advisor-challenger")]);
    expect(ports.comment.mock.calls[0]?.[1]).toContain("> no model");
    expect(ports.label).toHaveBeenCalledWith(12);
  });
});
