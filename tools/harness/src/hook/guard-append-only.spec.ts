import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendOnlyWarn,
  checkAppendOnly,
  isAppendOnly,
  writtenPath,
} from "./guard-append-only.js";
import { warn, type Hit } from "./guard-verdict.js";

vi.mock("./guard-verdict.js");

const LEDGER = ".kore/state/ledger.jsonl";
const HISTORY = ".claude/evals/history.jsonl";
const ROOT = "/repo";

beforeEach(() => {
  vi.mocked(warn).mockImplementation((rule: string, message: string): Hit => ({
    action: "warn",
    rule,
    message,
  }));
});

describe("isAppendOnly", () => {
  it("matches each append-only record, with or without a directory before it", () => {
    expect(isAppendOnly(HISTORY)).toBe(true);
    expect(isAppendOnly(`/repo/${LEDGER}`)).toBe(true);
    expect(isAppendOnly(".kore/state/journal/local.jsonl")).toBe(true);
    expect(isAppendOnly(`.kore/state/test-pass/${"a".repeat(40)}/x`)).toBe(
      true,
    );
  });

  it("does not match a suffixed copy of an append-only record, or an ordinary file", () => {
    expect(isAppendOnly(`${HISTORY}.bak`)).toBe(false);
    expect(isAppendOnly("docs/ledger.jsonl")).toBe(false);
    expect(isAppendOnly(".kore/state/ledger.jsonl.bak")).toBe(false);
  });

  it("matches each ledger archive, and a copy of one kept under a superseded or restored name", () => {
    for (const archived of [
      ".kore/state/ledger.archive-2026-11-26.jsonl.gz",
      ".kore/state/ledger.archive-2026-11-26.jsonl.gz.superseded-2026-12-05T08-00-00-000Z",
      ".kore/state/ledger.archive-2026-11-26.jsonl.gz.restored-2026-12-05T08-00-00-000Z",
    ]) {
      expect(isAppendOnly(archived)).toBe(true);
    }
  });

  it("matches each platform app flag window record and any copy beside it, so a hand edit is caught", () => {
    const WINDOW =
      "infra/app-outcomes/local/leads.new-checkout/20261123T100000000Z_20261123T110000000Z.json";
    expect(isAppendOnly(WINDOW)).toBe(true);
    expect(isAppendOnly(`/repo/${WINDOW}`)).toBe(true);
    expect(isAppendOnly(`${WINDOW}.bak`)).toBe(true);
    expect(isAppendOnly("docs/infra/app-outcomes.md")).toBe(false);
  });
});

describe("appendOnlyWarn", () => {
  it("warns under the append-only rule, naming the path and the fix", () => {
    const finding = appendOnlyWarn(LEDGER);
    expect(finding).toMatchObject({ action: "warn", rule: "append-only" });
    expect(warn).toHaveBeenCalledWith(
      "append-only",
      expect.stringContaining(`${LEDGER} is an append-only record`),
    );
    expect(vi.mocked(warn).mock.calls[0]?.[1]).toContain(
      "Instead, append through",
    );
  });
});

describe("appendOnlyWarn for a ledger archive", () => {
  it("names the archive and restore commands as the owners of a ledger archive file", () => {
    appendOnlyWarn(".kore/state/ledger.archive-2026-11-26.jsonl.gz");
    const message = vi.mocked(warn).mock.calls[0]?.[1] ?? "";
    expect(message).toContain("harness ledger archive <date>");
    expect(message).toContain("harness ledger restore");
  });
});

describe("writtenPath", () => {
  it("finds the target of a truncating redirect, and no target for an append", () => {
    const matches = (path: string) => path === LEDGER;
    expect(
      writtenPath("echo", ["x"], ["echo", "x", `>${LEDGER}`], matches),
    ).toBe(LEDGER);
    expect(
      writtenPath("echo", ["x"], ["echo", "x", `>>${LEDGER}`], matches),
    ).toBeUndefined();
  });

  it("finds the operand that a rewriting command changes", () => {
    const matches = (path: string) => path === LEDGER;
    expect(writtenPath("sed", ["-i", "s/a/b/", LEDGER], [], matches)).toBe(
      LEDGER,
    );
    expect(writtenPath("mv", ["a", LEDGER], [], matches)).toBe(LEDGER);
    expect(writtenPath("cp", ["a", LEDGER], [], matches)).toBe(LEDGER);
    expect(writtenPath("tee", ["-a", LEDGER], [], matches)).toBeUndefined();
    expect(writtenPath("cat", [LEDGER], [], matches)).toBeUndefined();
  });
});

describe("checkAppendOnly", () => {
  it("warns when rm or mv removes a protected directory, with or without the repository prefix", () => {
    expect(
      checkAppendOnly("rm", ["-rf", ".kore/state/journal"], [], ROOT),
    ).toMatchObject({
      rule: "append-only",
    });
    expect(
      checkAppendOnly("mv", [`${ROOT}/.kore/state`, "x"], [], ROOT),
    ).toMatchObject({
      rule: "append-only",
    });
  });

  it("warns when a rewriting command targets a record, and names the record", () => {
    checkAppendOnly("sed", ["-i", "s/a/b/", LEDGER], [], ROOT);
    expect(warn).toHaveBeenCalledWith(
      "append-only",
      expect.stringContaining(LEDGER),
    );
  });

  it("stays silent for an unrelated command, and never warns for a directory outside the protected set", () => {
    expect(checkAppendOnly("rm", ["-rf", "src/build"], [], ROOT)).toBeNull();
    expect(checkAppendOnly("cat", [LEDGER], [], ROOT)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns when rm or mv removes the platform's window store, which only the window writer appends to", () => {
    expect(
      checkAppendOnly("rm", ["-rf", "infra/app-outcomes"], [], ROOT),
    ).toMatchObject({ rule: "append-only" });
    expect(
      checkAppendOnly(
        "sed",
        ["-i", "s/passed/confirmed/", "infra/app-outcomes/local/x/a.json"],
        [],
        ROOT,
      ),
    ).toMatchObject({ rule: "append-only" });
  });
});
