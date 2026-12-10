import { beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger, type LedgerEvent } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import {
  recordSendBackEvent,
  sendBackLabel,
  sendBackLedgerOf,
} from "./send-back-record.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(),
}));

const MAIN = "/main";
const RERUN = "harness session spawn --role judge";
const NOW = new Date("2026-01-02T03:04:05.000Z");

type Logged = Partial<LedgerEvent>;

function ledgerWith(
  logged: Logged[] = [],
  record:
    | { ok: true; event: LedgerEvent }
    | { ok: false; field: string; message: string } = {
    ok: true,
    event: {} as LedgerEvent,
  },
) {
  const list = vi.fn(() =>
    Promise.resolve({ events: logged as LedgerEvent[], skipped: 0 }),
  );
  const write = vi.fn(() => Promise.resolve(record));
  const ledger = { list, record: write } as unknown as Ledger;
  return { ledger, list, write };
}

const clock = { now: () => NOW };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
});

describe("the send-back label", () => {
  it("is the reason followed by the first seven characters of the head", () => {
    expect(sendBackLabel("Too slow.", "abc1234def5678")).toBe(
      "Too slow. @abc1234",
    );
  });

  it("turns control characters and runs of whitespace into single spaces", () => {
    expect(sendBackLabel("Too\tslow\n\nagain", "abc1234")).toBe(
      "Too slow again @abc1234",
    );
  });

  it("cuts a long reason with an ellipsis, so the label stays within 100 characters and keeps the head", () => {
    const label = sendBackLabel("x".repeat(200), "abc1234def5678");

    expect(label.length).toBe(100);
    expect(label).toContain("…");
    expect(label.endsWith(" @abc1234")).toBe(true);
  });
});

describe("the send-back ledger", () => {
  it("opens the ledger at the default path of the main checkout", async () => {
    const deps = {
      env: {},
      runner: { run: vi.fn() },
      fs: { fs: true } as never,
      clock: { ...clock, sleep: () => Promise.resolve() },
      ids: { ids: true } as never,
    };

    await sendBackLedgerOf(deps);

    expect(Ledger).toHaveBeenCalledExactlyOnceWith(
      deps.fs,
      deps.clock,
      deps.ids,
      "/main/.kore/state/ledger.jsonl",
    );
  });

  it("refuses, naming the build, when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    await expect(
      sendBackLedgerOf({
        env: {},
        runner: { run: vi.fn() },
        fs: {} as never,
        clock: { now: () => NOW, sleep: () => Promise.resolve() },
        ids: {} as never,
      }),
    ).rejects.toThrow(
      "Run the built skills/bin/harness.mjs (mise run harness-build)",
    );
    expect(Ledger).not.toHaveBeenCalled();
  });
});

describe("the send-back event", () => {
  const sent = { pr: 7, label: "L @abc1234", category: "conflict" as const };

  it("records a send-back event for the pull request, timed by the clock, when none is logged", async () => {
    const { ledger, write } = ledgerWith();

    await recordSendBackEvent(ledger, clock, sent, RERUN);

    expect(write).toHaveBeenCalledExactlyOnceWith({
      source: "github",
      kind: "send-back",
      occurredAt: "2026-01-02T03:04:05.000Z",
      number: 7,
      label: "L @abc1234",
      category: "conflict",
    });
  });

  it("records nothing when the newest event for the pull request has the same label and category", async () => {
    const { ledger, write } = ledgerWith([
      { number: 7, label: "L @abc1234", category: "other" },
      { number: 7, label: "L @abc1234", category: "conflict" },
    ] as Logged[]);

    await recordSendBackEvent(ledger, clock, sent, RERUN);

    expect(write).not.toHaveBeenCalled();
  });

  it("records when the newest event for the pull request has another category", async () => {
    const { ledger, write } = ledgerWith([
      { number: 7, label: "L @abc1234", category: "conflict" },
      { number: 7, label: "L @abc1234", category: "other" },
    ] as Logged[]);

    await recordSendBackEvent(ledger, clock, sent, RERUN);

    expect(write).toHaveBeenCalledOnce();
  });

  it("ignores events logged for other pull requests", async () => {
    const { ledger, write } = ledgerWith([
      { number: 8, label: "L @abc1234", category: "conflict" },
    ] as Logged[]);

    await recordSendBackEvent(ledger, clock, sent, RERUN);

    expect(write).toHaveBeenCalledOnce();
  });

  it("refuses, with the ledger's message and the rerun to use, when the ledger rejects the event", async () => {
    const { ledger } = ledgerWith([], {
      ok: false,
      field: "number",
      message: "number must be positive.",
    });

    const refused = recordSendBackEvent(ledger, clock, sent, RERUN);

    await expect(refused).rejects.toThrow(JudgeError);
    await expect(refused).rejects.toThrow(
      "The reason is on PR #7, but its ledger event was rejected: number must be positive. Fix the ledger, then rerun `harness session spawn --role judge`; the comment is not posted twice.",
    );
  });
});
