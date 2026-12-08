import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender } from "../sender/index.js";
import { advisorStep } from "./advisor-plan.js";
import { ADVISOR_SESSION, runAdvisors } from "./advisor-run.js";
import {
  ADVISE,
  due,
  result,
  portsWith,
  ended,
} from "./advisor-run-support.js";
import { briefDigest } from "./markers.js";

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
});

describe("sessions of earlier steps", () => {
  it("settles each challenger before it starts the advisor, so no finished terminal is left", async () => {
    const ports = portsWith({ "chal-12-abcdef-sonnet": ended("done") });
    await runAdvisors(ports, [due()], [result()]);
    expect(ports.state).toHaveBeenCalledWith("chal-12-abcdef-sonnet");
    expect(ports.state).toHaveBeenCalledWith("chal-12-abcdef-haiku-retry");
    expect(ports.start.mock.calls[0]?.[0].name).toBe(ADVISE);
  });

  it("sweeps its sessions on each run, also when no brief is an advisor line any more", async () => {
    const ports = portsWith();
    await runAdvisors(ports, [due()], [result("one-way")]);
    expect(ports.sweep).toHaveBeenCalledTimes(1);
  });

  it("knows its own session names and no others", () => {
    for (const name of [ADVISE, `${ADVISE}-retry`, "chal-12-abcdef-opus"]) {
      expect(ADVISOR_SESSION.test(name)).toBe(true);
    }
    for (const name of ["advise-lead", "chal-12-notes", "pr12-reviewer"]) {
      expect(ADVISOR_SESSION.test(name)).toBe(false);
    }
  });

  it("does not hand a brief over while one of its sessions runs", async () => {
    const challenger = "chal-12-abcdef-sonnet";
    const ports = portsWith({
      [ADVISE]: ended("blocked"),
      [challenger]: { kind: "running" },
    });
    expect(await runAdvisors(ports, [due()], [result()])).toEqual([
      { text: `#12 waits for ${challenger}`, failed: false },
    ]);
    expect(ports.label).not.toHaveBeenCalled();
    expect(ports.comment).not.toHaveBeenCalled();
  });

  it("does not close a decided brief while one of its sessions runs", async () => {
    vi.mocked(readSender).mockReturnValue({
      command: "decision make",
      session: { role: "advisor", name: ADVISE },
    });
    const ports = portsWith({ [ADVISE]: { kind: "running" } });
    const lines = await runAdvisors(ports, [due(12, ["decided"])], [result()]);
    expect(lines).toEqual([{ text: `#12 waits for ${ADVISE}`, failed: false }]);
    expect(ports.close).not.toHaveBeenCalled();
    expect(ports.comment).not.toHaveBeenCalled();
  });
});

describe("a decided brief", () => {
  const decidedBy = (role: string, name: string, command = "decision make") =>
    vi.mocked(readSender).mockReturnValue({ command, session: { role, name } });

  it.each([ADVISE, `${ADVISE}-retry`])(
    "closes once %s has recorded its decision, on a busy host too",
    async (name) => {
      decidedBy("advisor", name);
      const ports = portsWith({ [name]: ended("done") });
      ports.refusal.mockResolvedValue("busy");
      const lines = await runAdvisors(
        ports,
        [due(12, ["decided"])],
        [result()],
      );
      expect(ports.state).toHaveBeenCalledWith(name);
      expect(ports.comment).toHaveBeenCalledTimes(1);
      expect(ports.record).toHaveBeenCalledWith(12);
      expect(ports.close).toHaveBeenCalledWith(12);
      expect(ports.start).not.toHaveBeenCalled();
      expect(lines).toEqual([
        { text: "#12 closed: the advisor decided it", failed: false },
      ]);
    },
  );

  it.each([
    ["advisor", "advise-12-000000", "decision make"],
    ["challenger", ADVISE, "decision make"],
    ["advisor", ADVISE, "gh issue comment"],
  ])(
    "does not close on a comment from %s %s (%s)",
    async (role, name, command) => {
      decidedBy(role, name, command);
      const ports = portsWith();
      await runAdvisors(ports, [due(12, ["other"])], [result()]);
      expect(ports.close).not.toHaveBeenCalled();
    },
  );
});

describe("failures", () => {
  it("says once on the brief that a session cannot start, and reports the run as failed each time", async () => {
    const ports = portsWith();
    ports.start.mockResolvedValue("no parent");
    const [line] = await runAdvisors(ports, [due()], [result()]);
    expect(line).toEqual({
      text: `#12 could not start ${ADVISE}: no parent`,
      failed: true,
    });
    const body = ports.comment.mock.calls[0]?.[1] ?? "";
    expect(body).toContain("> no parent");
    expect(ports.label).not.toHaveBeenCalled();

    ports.comment.mockClear();
    const [again] = await runAdvisors(ports, [due(12, [body])], [result()]);
    expect(again?.failed).toBe(true);
    expect(ports.start).toHaveBeenCalledTimes(2);
    expect(ports.comment).not.toHaveBeenCalled();
  });

  it("adds no label when the hand-over comment fails, so the owner never gets it without its reason", async () => {
    const ports = portsWith({ [ADVISE]: ended("blocked") });
    ports.comment.mockResolvedValue("gh is down");
    expect(await runAdvisors(ports, [due()], [result()])).toEqual([
      {
        text: "#12 could not be handed to the owner: gh is down",
        failed: true,
      },
    ]);
    expect(ports.label).not.toHaveBeenCalled();
  });

  it("does not close a decided brief whose event is not recorded, so the next run records it", async () => {
    vi.mocked(readSender).mockReturnValue({
      command: "decision make",
      session: { role: "advisor", name: ADVISE },
    });
    const ports = portsWith();
    ports.record.mockResolvedValue("the ledger is locked");
    expect(
      await runAdvisors(ports, [due(12, ["decided"])], [result()]),
    ).toEqual([
      { text: "#12 could not be closed: the ledger is locked", failed: true },
    ]);
    expect(ports.close).not.toHaveBeenCalled();
  });

  it("reports a close that fails", async () => {
    vi.mocked(readSender).mockReturnValue({
      command: "decision make",
      session: { role: "advisor", name: ADVISE },
    });
    const ports = portsWith();
    ports.close.mockResolvedValue("gh is down");
    expect(
      await runAdvisors(ports, [due(12, ["decided"])], [result()]),
    ).toEqual([{ text: "#12 could not be closed: gh is down", failed: true }]);
  });
});
