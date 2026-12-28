import { expect, test } from "vitest";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";

test("the stub holds no version of any secret, so the API removes nothing", async () => {
  for (const version of [1, 7]) {
    const answer = await refusesEveryRestorableBackup.holdsVersion(
      "acme/billing/api-key",
      version,
    );
    expect(answer.holds).toBe(false);
  }
});

test("the stub's reason says that no check exists, and names the issue that adds the check", async () => {
  const answer = await refusesEveryRestorableBackup.holdsVersion(
    "acme/billing/api-key",
    1,
  );
  expect(answer.reason).toContain("so this API removes nothing");
  expect(answer.reason).toContain(
    "https://github.com/corekraft/kore/issues/6369",
  );
});
