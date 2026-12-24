import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./security-support.js";
import { writeBackupWriteCredential } from "./backup-write-credential.js";

const ID = "AKIA-TEST-WRITE-ID";
const SECRET = "test-write-secret-value";
const document = JSON.stringify({
  AWS_ACCESS_KEY_ID: ID,
  AWS_SECRET_ACCESS_KEY: SECRET,
});
const backup = {
  target: {
    endpoint: "https://s3.example.com",
    bucket: "backups",
    region: "eu-west-1",
    pathStyle: true,
    kind: "interim",
    credentials: { secret: "backup-write" },
  },
  retention: { daily: 14 },
  schedule: "02:00",
};
const environment = {
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
  features: { "database-backups": true },
  backup,
};

function kubectl(exists = false) {
  return fakeRunner((_command, args) =>
    args.includes("get") && exists ? "secret/backup-write" : "",
  );
}

function applyCall(run: ReturnType<typeof kubectl>["run"]) {
  return run.mock.calls.find(([, args]) => args.includes("apply"))!;
}

async function refusalOf(operation: () => Promise<unknown>): Promise<string> {
  try {
    await operation();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("the operation did not refuse");
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const method of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
});

test("refuses while database-backups is off, before reading stdin or running kubectl", async () => {
  const { runner, run } = kubectl();
  const stdin = vi.fn(async () => document);
  const repository = fakeRepository({
    ...environment,
    features: { "database-backups": false },
  });
  expect(
    await refusalOf(() =>
      writeBackupWriteCredential(repository, runner, stdin),
    ),
  ).toContain("database-backups is off in vps");
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("applies the Secret from stdin with kubectl apply --server-side, a field manager and --filename=-", async () => {
  const { runner, run } = kubectl();
  const result = await writeBackupWriteCredential(
    fakeRepository(environment),
    runner,
    async () => document,
  );
  const [command, args, options] = applyCall(run);
  expect(command).toBe("kubectl");
  expect(args).toEqual(
    expect.arrayContaining([
      "--context",
      "kore-vps",
      "--namespace",
      "kore-backup",
      "--server-side",
      "--field-manager=kore-backup-credential",
      "--filename=-",
    ]),
  );
  expect(JSON.parse(options!.input!)).toMatchObject({
    kind: "Secret",
    metadata: { name: "backup-write", namespace: "kore-backup" },
    stringData: { AWS_ACCESS_KEY_ID: ID, AWS_SECRET_ACCESS_KEY: SECRET },
  });
  expect(result).toEqual({
    status: "created",
    secret: "backup-write",
    namespace: "kore-backup",
  });
});

test("puts no value in any argument and no value in any log", async () => {
  const { runner, run } = kubectl();
  await writeBackupWriteCredential(
    fakeRepository(environment),
    runner,
    async () => document,
  );
  const argv = JSON.stringify(run.mock.calls.map(([, args]) => args));
  const logged = vi.mocked(console.log).mock.calls.flat().join("\n");
  expect(argv).not.toContain(ID);
  expect(argv).not.toContain(SECRET);
  expect(logged).not.toContain(SECRET);
});

test("reports updated when the Secret already exists", async () => {
  const { runner } = kubectl(true);
  expect(
    await writeBackupWriteCredential(
      fakeRepository(environment),
      runner,
      async () => document,
    ),
  ).toMatchObject({ status: "updated" });
});

test.each([
  ["is not one JSON object", `${SECRET} is not json`, "not one JSON object"],
  ["is empty", "", "not one JSON object"],
  [
    "has a key missing",
    JSON.stringify({ AWS_ACCESS_KEY_ID: ID }),
    "AWS_SECRET_ACCESS_KEY",
  ],
  [
    "holds an extra key",
    JSON.stringify({
      AWS_ACCESS_KEY_ID: ID,
      AWS_SECRET_ACCESS_KEY: SECRET,
      EXTRA: "x",
    }),
    "EXTRA",
  ],
  [
    "has an empty value",
    JSON.stringify({ AWS_ACCESS_KEY_ID: ID, AWS_SECRET_ACCESS_KEY: "" }),
    "AWS_SECRET_ACCESS_KEY",
  ],
])(
  "refuses stdin that %s, naming what is wrong and no value, before running kubectl",
  async (_case, input, named) => {
    const { runner, run } = kubectl();
    const message = await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository(environment),
        runner,
        async () => input,
      ),
    );
    expect(message).toContain(named);
    expect(message).not.toContain(SECRET);
    expect(run).not.toHaveBeenCalled();
  },
);

test("redacts a value that kubectl echoes in its error", async () => {
  const run = vi.fn(async () => {
    throw new Error(`kubectl rejected ${SECRET}`);
  });
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      fakeRepository(environment),
      { run } as never,
      async () => document,
    ),
  );
  expect(message).not.toContain(SECRET);
});

test.each(["vps", "nonprod"])(
  "refuses --database in %s, naming the ticket that refuses an own backup target, before stdin is read or kubectl runs, so no database key replaces a shared one",
  async (name) => {
    const { runner, run } = kubectl();
    const stdin = vi.fn(async () => document);
    const message = await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository({ ...environment, name }),
        runner,
        stdin,
        "flag-service-db",
      ),
    );
    expect(message).toContain(
      "A database with its own backup target has no allowed key source",
    );
    expect(message).toContain("https://github.com/corekraft/kore/issues/8927");
    expect(message).toContain("flag-service-db");
    expect(stdin).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  },
);

test("the --database refusal in vps has the exact text, with no entry to remove", async () => {
  const { runner } = kubectl();
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      fakeRepository(environment),
      runner,
      async () => document,
      "flag-service-db",
    ),
  );
  expect(message).toBe(
    'kore backup write-credential refuses --database flag-service-db in vps. It read and applied nothing. No database gets its own backup target. Do not pipe this key. This command applies only the write key of the shared target, and only for a vps target of kind interim. See "A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927).',
  );
});

test("the --database refusal says to remove the entry only when the overlay declares that entry", async () => {
  const { runner } = kubectl();
  const declared = fakeRepository({
    ...environment,
    backup: {
      ...backup,
      databaseTargets: [{ database: "flag-service-db" }],
    },
  });
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      declared,
      runner,
      async () => document,
      "flag-service-db",
    ),
  );
  expect(message).toBe(
    'kore backup write-credential refuses --database flag-service-db in vps. It read and applied nothing. No database gets its own backup target. Do not pipe this key. Remove the entry for flag-service-db from backup.databaseTargets in the vps overlay. This command applies only the write key of the shared target, and only for a vps target of kind interim. See "A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927).',
  );
});

test("the --database refusal in nonprod has the same next step, with no branch per environment", async () => {
  const { runner } = kubectl();
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      fakeRepository({ ...environment, name: "nonprod" }),
      runner,
      async () => document,
      "flag-service-db",
    ),
  );
  expect(message).toBe(
    'kore backup write-credential refuses --database flag-service-db in nonprod. It read and applied nothing. No database gets its own backup target. Do not pipe this key. This command applies only the write key of the shared target, and only for a vps target of kind interim. See "A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927).',
  );
});

test("with database-backups off, a database and a non-vps environment get the flag refusal, as on main, so the output stays the same", async () => {
  const { runner } = kubectl();
  const off = { "database-backups": false };
  expect(
    await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository({ ...environment, features: off }),
        runner,
        async () => document,
        "flag-service-db",
      ),
    ),
  ).toContain("database-backups is off in vps");
  expect(
    await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository({ ...environment, name: "nonprod", features: off }),
        runner,
        async () => document,
      ),
    ),
  ).toContain("database-backups is off in nonprod");
});

test.each(["nonprod", "prod"])(
  "refuses the main target in %s, naming the ticket that refuses an own backup target, before stdin is read or kubectl runs: only vps may write its credential",
  async (name) => {
    const { runner, run } = kubectl();
    const stdin = vi.fn(async () => document);
    const message = await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository({ ...environment, name }),
        runner,
        stdin,
      ),
    );
    expect(message).toBe(
      `kore backup write-credential refuses ${name}. It read and applied nothing. Do not pipe this key. This command applies the write key only for a vps target of kind interim. No command applies it for ${name} yet. See docs/operations/backups.md.`,
    );
    expect(stdin).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  },
);

test("refuses a vps target that is off-host, before stdin is read or kubectl runs, so nothing is applied", async () => {
  const { runner, run } = kubectl();
  const stdin = vi.fn(async () => document);
  const offHost = {
    ...environment,
    backup: { ...backup, target: { ...backup.target, kind: "off-host" } },
  };
  const message = await refusalOf(() =>
    writeBackupWriteCredential(fakeRepository(offHost), runner, stdin),
  );
  expect(message).toBe(
    "kore backup write-credential refuses vps. The backup target has kind off-host. The command read and applied nothing. Do not pipe this key, and do not change the kind to pass this check. This command applies the write key only for a vps target of kind interim. See docs/operations/backups.md.",
  );
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});
