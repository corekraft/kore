import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { fakeRepository } from "./platform-support.js";
import { readResetMarker } from "./version-fence-reset.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const MARKER_PATH = "/repo/infra/environments/nonprod/record-reset.yaml";
const RECORDED = "1111111111111111111111111111111111111111";
const REASON = "nonprod was reset after a fork";

const fenceOn = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const fenceOff = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": false },
}) as unknown as Repository;

const validText = `by: release owner\nreason: ${REASON}\nrecordedCommit: ${RECORDED}\n`;

function markerText(text: string): void {
  vi.mocked(readFile).mockResolvedValue(text);
}

function markerMissing(): void {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error(`ENOENT: no such file ${MARKER_PATH}`), {
      code: "ENOENT",
    }),
  );
}

async function refusalOf(text: string): Promise<string> {
  markerText(text);
  try {
    await readResetMarker(fenceOn);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("the marker was read, so no refusal was given");
}

test("reads nothing while the flag is off", async () => {
  await expect(readResetMarker(fenceOff)).resolves.toBeUndefined();
  expect(readFile).not.toHaveBeenCalled();
});

test("returns no marker when the checkout has no marker file", async () => {
  markerMissing();
  await expect(readResetMarker(fenceOn)).resolves.toBeUndefined();
});

test("reads the by, reason and recordedCommit keys of the environment's marker file", async () => {
  markerText(validText);
  await expect(readResetMarker(fenceOn)).resolves.toEqual({
    by: "release owner",
    reason: REASON,
    recordedCommit: RECORDED,
  });
  expect(readFile).toHaveBeenCalledWith(MARKER_PATH, "utf8");
});

test("refuses a marker with no by key, and names the by key and the rerun", async () => {
  const message = await refusalOf(
    `reason: ${REASON}\nrecordedCommit: ${RECORDED}\n`,
  );
  expect(message).toContain("`by`");
  expect(message).toContain(MARKER_PATH);
  expect(message).toContain("rerun platform up");
});

test("refuses a marker with an empty reason, and names the reason key", async () => {
  const message = await refusalOf(
    `by: release owner\nreason:\nrecordedCommit: ${RECORDED}\n`,
  );
  expect(message).toContain("`reason`");
  expect(message).toContain("rerun platform up");
});

test("refuses a recordedCommit that is not a full commit id, and names the key", async () => {
  const message = await refusalOf(
    `by: release owner\nreason: ${REASON}\nrecordedCommit: abc123\n`,
  );
  expect(message).toContain("`recordedCommit`");
  expect(message).toContain("abc123");
});

test("names the flag when the marker cannot be read for another reason", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
  );
  await expect(readResetMarker(fenceOn)).rejects.toThrow(
    "while the flag `platform-up-version-fence` is on",
  );
});
