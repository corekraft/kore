import { beforeEach, expect, test, vi } from "vitest";
import { backupTargetErrors } from "./backup-target.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { schemaErrors } from "./schema-subset.js";
import { isAgeRecipient } from "./sops-recipients.js";
import type { BackupDeclaration, Repository } from "./types.js";

vi.mock("./schema-subset.js", () => ({ schemaErrors: vi.fn() }));
vi.mock("./sops-recipients.js", async (importOriginal) => ({
  PLACEHOLDER_RECIPIENT: (
    await importOriginal<typeof import("./sops-recipients.js")>()
  ).PLACEHOLDER_RECIPIENT,
  isAgeRecipient: vi.fn(),
}));

const RECIPIENT = `age1${"q".repeat(58)}`;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(schemaErrors).mockReturnValue([]);
  vi.mocked(isAgeRecipient).mockReturnValue(true);
});

const declaration: BackupDeclaration = {
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backups",
    region: "us-east-1",
    pathStyle: false,
    credentials: { secret: "kore-backup-target" },
    kind: "off-host",
  },
  retention: { daily: 14 },
  schedule: "03:30",
};

function inOverlay(name: string, backup: BackupDeclaration): Repository {
  const environment = fakeEnvironment({
    name,
    provider: "managed",
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: {},
    backup,
  });
  return fakeRepository({ environment, sopsRecipients: [RECIPIENT] });
}

test("3 daily backups report nothing in the nonprod overlay, which keeps 3 days of copies", () => {
  expect(
    backupTargetErrors(
      inOverlay("nonprod", { ...declaration, retention: { daily: 3 } }),
    ),
  ).toEqual([]);
});

test("3 daily backups are refused in vps, and the message names 14 as the value to set", () => {
  expect(
    backupTargetErrors(
      inOverlay("vps", { ...declaration, retention: { daily: 3 } }),
    ),
  ).toEqual([
    "backup.retention.daily must be 14, or 3 in the nonprod overlay only; got 3 in vps; set it to 14",
  ]);
});

test("a daily count of neither 14 nor 3 is refused in nonprod, and the message names 3 as the value to set", () => {
  expect(
    backupTargetErrors(
      inOverlay("nonprod", { ...declaration, retention: { daily: 7 } }),
    ),
  ).toEqual([
    "backup.retention.daily must be 14, or 3 in the nonprod overlay only; got 7 in nonprod; set it to 3",
  ]);
});
