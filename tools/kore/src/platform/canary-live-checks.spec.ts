import { beforeEach, expect, test, vi } from "vitest";
import {
  imageDigests,
  recordOfDay,
  reportShowsMinute,
  servedByLockedDigest,
} from "./canary-live-checks.js";
import { canaryRecordErrors } from "../cluster/index.js";

vi.mock("../cluster/index.js", () => ({

  assertManagedCluster: async () => undefined,  canaryRecordErrors: vi.fn(),
}));

const DIGEST_A = `sha256:${"a".repeat(64)}`;
const DIGEST_B = `sha256:${"b".repeat(64)}`;
const DIGEST_C = `sha256:${"c".repeat(64)}`;
const DAY = "2026-12-08";
const MINUTE = "2026-12-08T10:15Z";

beforeEach(() => {
  vi.mocked(canaryRecordErrors).mockReset();
  vi.mocked(canaryRecordErrors).mockImplementation((value) =>
    (value as { refused?: boolean }).refused ? ["refused"] : [],
  );
});

test("imageDigests returns the digest after @ of each reference", () => {
  expect(
    imageDigests([
      `registry.kore.internal/app/api@${DIGEST_A}`,
      `registry.kore.internal/app/web@${DIGEST_B}`,
    ]),
  ).toEqual([DIGEST_A, DIGEST_B]);
});

test("imageDigests throws an error that names the reference with no digest", () => {
  const reference = "registry.kore.internal/app/api:latest";
  expect(() =>
    imageDigests([`registry.kore.internal/app/web@${DIGEST_A}`, reference]),
  ).toThrowError(reference);
});

test("servedByLockedDigest is true when every digest is in the lock", () => {
  expect(
    servedByLockedDigest(
      [
        `registry.kore.internal/app/api@${DIGEST_A}`,
        `registry.kore.internal/app/web@${DIGEST_B}`,
      ],
      [DIGEST_A, DIGEST_B, DIGEST_C],
    ),
  ).toBe(true);
});

test("servedByLockedDigest is false when one digest is not in the lock", () => {
  expect(
    servedByLockedDigest(
      [
        `registry.kore.internal/app/api@${DIGEST_A}`,
        `registry.kore.internal/app/web@${DIGEST_C}`,
      ],
      [DIGEST_A, DIGEST_B],
    ),
  ).toBe(false);
});

test("servedByLockedDigest is false for an empty list of references", () => {
  expect(servedByLockedDigest([], [DIGEST_A])).toBe(false);
});

test("reportShowsMinute is true for the minute that the report text holds", () => {
  expect(
    reportShowsMinute(`canary ok at ${MINUTE} from pod canary-0`, MINUTE),
  ).toBe(true);
});

test("reportShowsMinute is false for a minute that the report text does not hold", () => {
  expect(
    reportShowsMinute(
      `canary ok at ${MINUTE} from pod canary-0`,
      "2026-12-08T11:15Z",
    ),
  ).toBe(false);
});

test("recordOfDay returns the first line of the day that the record check accepts", () => {
  const first = JSON.stringify({ minute: MINUTE, ok: true });
  const second = JSON.stringify({ minute: "2026-12-08T11:15Z", ok: true });
  expect(recordOfDay([first, second], DAY)).toBe(first);
});

test("recordOfDay skips a line that does not parse as JSON", () => {
  const valid = JSON.stringify({ minute: MINUTE });
  expect(recordOfDay(["{not json", valid], DAY)).toBe(valid);
});

test("recordOfDay skips a line that the record check refuses", () => {
  const refused = JSON.stringify({ minute: MINUTE, refused: true });
  const valid = JSON.stringify({ minute: "2026-12-08T11:15Z" });
  expect(recordOfDay([refused, valid], DAY)).toBe(valid);
});

test("recordOfDay ignores a valid line of another day", () => {
  const otherDay = JSON.stringify({ minute: "2026-12-07T10:15Z" });
  expect(recordOfDay([otherDay], DAY)).toBeUndefined();
});

test("recordOfDay returns undefined when no line matches", () => {
  expect(recordOfDay([], DAY)).toBeUndefined();
});
