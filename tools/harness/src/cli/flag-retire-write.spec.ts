// Docs: docs/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md
import { describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { RetireEdits } from "./flag-retire-edits.js";
import { writeEditsThen } from "./flag-retire-write.js";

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

  it("names a failure the commit throws that is not a refusal, and still puts the files back", async () => {
    const { fs, writeFile } = fakeFs(NO_FAILURE);
    await expect(
      writeEditsThen(fs, BASE, EDITS, () =>
        Promise.reject(new Error("socket hang up")),
      ),
    ).rejects.toThrow(
      "The retirement failed: socket hang up. Every file was put back, so nothing changed: fix the cause, then rerun.",
    );
    expect(writeFile).toHaveBeenCalledWith(
      `${BASE}/${OVERLAY}`,
      "OVERLAY BEFORE",
    );
  });
});

describe("writeEditsThen when a write fails partway", () => {
  it("does not run the commit, puts back the file that failed and the one before it, and names the cause", async () => {
    const { fs, writeFile } = fakeFs(MANIFEST_WRITE_FAILS);
    const commit = vi.fn(() => Promise.resolve("PRINTED"));
    await expect(writeEditsThen(fs, BASE, EDITS, commit)).rejects.toThrow(
      new FlagError(
        "The retirement failed: EIO: disk full. Every file was put back, so nothing changed: fix the cause, then rerun.",
      ),
    );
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
