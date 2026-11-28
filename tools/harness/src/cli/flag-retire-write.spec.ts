// Docs: docs/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md
import { describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { parseEvent } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { RetireEdits } from "./flag-retire-edits.js";
import { retiredEvent, writeEditsThen } from "./flag-retire-write.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  parseEvent: vi.fn(),
}));

const BASE = "/repo";
const OVERLAY = "infra/environments/local/environment.yaml";
const MANIFEST = "infra/catalog/flags.yaml";

const EDITS: RetireEdits = {
  overlays: [
    { path: OVERLAY, original: "OVERLAY BEFORE", text: "OVERLAY WITHOUT" },
  ],
  manifest: {
    path: MANIFEST,
    original: "MANIFEST BEFORE",
    text: "MANIFEST WITHOUT",
  },
};

/**
 * A file system whose writes record their path and text. `fails` returns the
 * message a write rejects with, or undefined for a write that succeeds.
 */
function fakeFs(fails: (path: string, content: string) => string | undefined) {
  const writeFile = vi.fn((path: string, content: string) => {
    const message = fails(path, content);
    return message === undefined
      ? Promise.resolve()
      : Promise.reject(new Error(message));
  });
  return { fs: { writeFile } as unknown as FileSystem, writeFile };
}

const NO_FAILURE = () => undefined;

/** The FlagError a run is refused with; fails the test when it settles any other way. */
async function refusalOf(run: Promise<unknown>): Promise<FlagError> {
  const thrown = await run.then(
    () => undefined,
    (error: unknown) => error,
  );
  if (!(thrown instanceof FlagError)) {
    throw new Error(`expected a FlagError refusal, got ${String(thrown)}`);
  }
  return thrown;
}
const MANIFEST_WRITE_FAILS = (path: string, content: string) =>
  path === `${BASE}/${MANIFEST}` && content === "MANIFEST WITHOUT"
    ? "EIO: disk full"
    : undefined;

describe("writeEditsThen when the writes and the commit succeed", () => {
  it("writes each overlay and then the manifest with their edited text, and runs the commit after them", async () => {
    const { fs, writeFile } = fakeFs(NO_FAILURE);
    const commit = vi.fn(() => Promise.resolve("PRINTED"));
    await writeEditsThen(fs, BASE, EDITS, commit);
    expect(writeFile.mock.calls).toEqual([
      [`${BASE}/${OVERLAY}`, "OVERLAY WITHOUT"],
      [`${BASE}/${MANIFEST}`, "MANIFEST WITHOUT"],
    ]);
    expect(commit.mock.invocationCallOrder[0]).toBeGreaterThan(
      writeFile.mock.invocationCallOrder[1] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("returns what the commit returns, so the caller can print it", async () => {
    const { fs } = fakeFs(NO_FAILURE);
    await expect(
      writeEditsThen(fs, BASE, EDITS, () => Promise.resolve("PRINTED")),
    ).resolves.toBe("PRINTED");
  });
});

describe("writeEditsThen when the commit refuses after the writes", () => {
  it("puts every rewritten file back to the text it held before, and rethrows the refusal", async () => {
    const { fs, writeFile } = fakeFs(NO_FAILURE);
    const refusal = new FlagError("the ledger rejected the event");
    await expect(
      writeEditsThen(fs, BASE, EDITS, () => Promise.reject(refusal)),
    ).rejects.toBe(refusal);
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${OVERLAY}`,
      "OVERLAY BEFORE",
    );
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${MANIFEST}`,
      "MANIFEST BEFORE",
    );
  });

  it("rethrows a failure the commit throws that is not a refusal unchanged, with its stack, once the files are put back", async () => {
    const { fs, writeFile } = fakeFs(NO_FAILURE);
    const bug = new TypeError("Cannot read properties of undefined");
    const thrown = await writeEditsThen(fs, BASE, EDITS, () =>
      Promise.reject(bug),
    ).catch((error: unknown) => error);
    expect(thrown).toBe(bug);
    expect(thrown).not.toBeInstanceOf(FlagError);
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${OVERLAY}`,
      "OVERLAY BEFORE",
    );
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${MANIFEST}`,
      "MANIFEST BEFORE",
    );
  });

  it("names a file it could not put back after a commit failure, keeping that failure as the cause", async () => {
    const { fs } = fakeFs((_path, content) =>
      content === "MANIFEST BEFORE" ? "EACCES: permission denied" : undefined,
    );
    const bug = new TypeError("Cannot read properties of undefined");
    const thrown = await refusalOf(
      writeEditsThen(fs, BASE, EDITS, () => Promise.reject(bug)),
    );
    expect(thrown.message).toBe(
      `The retirement failed: Cannot read properties of undefined. Putting back ${MANIFEST} (EACCES: permission denied) also failed, so those files still hold the retirement's edit: restore their original text by hand, then rerun.`,
    );
    expect(thrown.cause).toBe(bug);
  });
});

describe("writeEditsThen when a write fails partway", () => {
  it("does not run the commit, puts back the file that failed and the one before it, and names the cause", async () => {
    const { fs, writeFile } = fakeFs(MANIFEST_WRITE_FAILS);
    const commit = vi.fn(() => Promise.resolve("PRINTED"));
    const thrown = await refusalOf(writeEditsThen(fs, BASE, EDITS, commit));
    expect(thrown.message).toBe(
      "The retirement failed: EIO: disk full. Every file was put back, so nothing changed: fix the cause, then rerun.",
    );
    expect(thrown.cause).toEqual(new Error("EIO: disk full"));
    expect(commit).not.toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${OVERLAY}`,
      "OVERLAY BEFORE",
    );
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${MANIFEST}`,
      "MANIFEST BEFORE",
    );
  });

  it("names each file it could not put back, so the writer can restore it by hand", async () => {
    const { fs } = fakeFs(
      (path, content) =>
        MANIFEST_WRITE_FAILS(path, content) ??
        (content === "OVERLAY BEFORE"
          ? "EACCES: permission denied"
          : undefined),
    );
    await expect(
      writeEditsThen(fs, BASE, EDITS, () => Promise.resolve("PRINTED")),
    ).rejects.toThrow(
      `Putting back ${OVERLAY} (EACCES: permission denied) also failed, so those files still hold the retirement's edit: restore their original text by hand, then rerun.`,
    );
  });
});

describe("retiredEvent", () => {
  const AT = new Date("2026-11-20T00:00:00.000Z");
  const EVENT: Extract<ReturnType<typeof parseEvent>, { ok: true }>["event"] = {
    source: "claude",
    kind: "flag.retired",
    occurredAt: "2026-11-20T00:00:00.000Z",
    label: "suborg-tenancy",
  };

  it("builds the flag.retired event for the flag at the given time, checked as caller input by the ledger's rules", () => {
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: EVENT });
    expect(retiredEvent("suborg-tenancy", AT)).toEqual(EVENT);
    expect(parseEvent).toHaveBeenCalledWith(EVENT, "input");
  });

  it("refuses an event the ledger's rules reject, naming why and that no file was written", () => {
    vi.mocked(parseEvent).mockReturnValue({
      ok: false,
      field: "label",
      message: "label is too long",
    });
    expect(() => retiredEvent("suborg-tenancy", AT)).toThrow(
      new FlagError(
        "suborg-tenancy is not retired: its flag.retired ledger event is invalid: label is too long. No file was written.",
      ),
    );
  });
});
