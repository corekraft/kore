import { beforeEach, expect, test, vi } from "vitest";
import { backupCommand } from "./commands-backup.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { mutateAction } from "./context.js";

vi.mock("../cluster/index.js");
vi.mock("../resolver/index.js");
vi.mock("./context.js");
vi.mock("./output.js");
vi.mock("./commands-backup-ledger.js");

const backup = {
  target: {
    endpoint: "https://s3.example.com",
    bucket: "backups",
    region: "auto",
    pathStyle: true,
    kind: "interim",
    credentials: { secret: "backup-write" },
  },
  retention: { daily: 14 },
  schedule: "02:00",
};

function repositoryNamed(name: string) {
  return fakeRepository({
    name,
    provider: "managed",
    kubeContext: `kore-${name}`,
    features: { "database-backups": true },
    backup,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

async function writeWith(
  repository: ReturnType<typeof fakeRepository>,
  flags: Map<string, string | boolean>,
): Promise<void> {
  const context = fakeContext({
    command: "backup",
    action: "write-credential",
    repository,
    parsed: { positional: [], flags },
  });
  await backupCommand(context);
  const actions = vi.mocked(mutateAction).mock.calls.at(-1)![1];
  await actions["write-credential"]!(context, sharedRunner);
}

test.each(["vps", "nonprod"])(
  "write-credential --database in %s refuses, naming ticket 8927, and applies nothing",
  async (name) => {
    await expect(
      writeWith(
        repositoryNamed(name),
        new Map([["database", "flag-service-db"]]),
      ),
    ).rejects.toThrow("ticket 8927");
    expect(sharedRunner.run).not.toHaveBeenCalledWith(
      "kubectl",
      expect.arrayContaining(["apply"]),
      expect.anything(),
    );
  },
);

test.each(["nonprod", "prod"])(
  "write-credential of the main target in %s refuses, naming ticket 8927, and applies nothing",
  async (name) => {
    await expect(writeWith(repositoryNamed(name), new Map())).rejects.toThrow(
      "ticket 8927",
    );
    expect(sharedRunner.run).not.toHaveBeenCalledWith(
      "kubectl",
      expect.arrayContaining(["apply"]),
      expect.anything(),
    );
  },
);
