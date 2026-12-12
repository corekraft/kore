import { beforeEach, describe, expect, it, vi } from "vitest";
import { readInventory } from "../guardrail/index.js";
import {
  applyChecklist,
  charterGuardOn,
  guardCharter,
  modesFrom,
  precheck,
  type ItemModes,
} from "../judge/index.js";
import { Ledger } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf } from "./judge-command-support.js";
import { recordDeclaration } from "./judge-declaration-command.js";
import { withEvidence } from "./judge-evidence.js";
import { guardSelfChange } from "./judge-self-change.js";
import { checkedPrecheck, record } from "./judge-shared.js";

vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  readInventory: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  applyChecklist: vi.fn(),
  charterGuardOn: vi.fn(),
  guardCharter: vi.fn(),
  mergedResultGateOn: vi.fn(),
  modesFrom: vi.fn(),
  precheck: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-evidence.js");
vi.mock("./judge-self-change.js");

const MODES = { scan: "audit" } as unknown as ItemModes;
const INVENTORY = {} as Awaited<ReturnType<typeof readInventory>>;
const readFile = vi.fn();
const context = () =>
  contextWith({ fs: { readFile }, clock: CLOCK }, {}, false);

function ledgerWith() {
  const fake = fakeLedger();
  vi.mocked(Ledger).mockImplementation(function () {
    return fake.ledger;
  });
  return fake;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(readInventory).mockResolvedValue(INVENTORY);
  vi.mocked(modesFrom).mockReturnValue(MODES);
  vi.mocked(charterGuardOn).mockResolvedValue(true);
});

describe("checked precheck in app mode skips the kore-only reads and guards", () => {
  it("passes the app option to precheck, runs no evidence read, charter guard or self-change guard, and still reads the checklist modes from the kore inventory", async () => {
    const read = reportOf();
    const applied = reportOf({ ok: false });
    vi.mocked(precheck).mockResolvedValue(read);
    vi.mocked(applyChecklist).mockReturnValue(applied);
    const c = context();

    expect(await checkedPrecheck(c, "/r", "o/k", 42, ["bot"], true)).toBe(
      applied,
    );
    expect(precheck).toHaveBeenCalledWith(c, "/r", "o/k", 42, ["bot"], {
      app: true,
    });
    expect(readInventory).toHaveBeenCalledWith(expect.any(Function), "/main");
    expect(modesFrom).toHaveBeenCalledWith(INVENTORY);
    expect(applyChecklist).toHaveBeenCalledWith(
      read,
      expect.objectContaining(MODES),
      new Set(),
    );
    expect(withEvidence).not.toHaveBeenCalled();
    expect(charterGuardOn).not.toHaveBeenCalled();
    expect(guardCharter).not.toHaveBeenCalled();
    expect(guardSelfChange).not.toHaveBeenCalled();
  });
});

describe("record and recordDeclaration write nothing in app mode", () => {
  it("appends no ledger event for a report recorded in app mode", async () => {
    const fake = ledgerWith();

    await record(context(), reportOf({ pattern: "none" }), true);

    expect(fake.write).not.toHaveBeenCalled();
  });

  it("appends the precheck event for a report recorded without app mode", async () => {
    const fake = ledgerWith();

    await record(context(), reportOf({ pattern: "none" }));

    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "precheck", number: 42 }),
    );
  });

  it("appends no declaration event for friction recorded in app mode", async () => {
    const fake = ledgerWith();

    await recordDeclaration(
      context(),
      reportOf({ friction: ["none-declared"] }),
      true,
    );

    expect(fake.write).not.toHaveBeenCalled();
  });

  it("appends the declaration event for friction recorded without app mode", async () => {
    const fake = ledgerWith();

    await recordDeclaration(
      context(),
      reportOf({ friction: ["none-declared"] }),
    );

    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "declaration.audited",
        label: "none-declared",
        number: 42,
      }),
    );
  });
});
