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

const flagger = {
  database: "flag-service-db",
  bucket: "kore-flagger-backups",
  credentials: { secret: "flagger-backup-write" },
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};

test("with a database, the Secret is the one that its own target names, not the shared one", async () => {
  const { runner, run } = kubectl();
  const result = await writeBackupWriteCredential(
    fakeRepository({
      ...environment,
      backup: { ...backup, databaseTargets: [flagger] },
    }),
    runner,
    async () => document,
    "flag-service-db",
  );
  expect(result.secret).toBe("flagger-backup-write");
  expect(JSON.parse(applyCall(run)[2]!.input!).metadata.name).toBe(
    "flagger-backup-write",
  );
});

test("a database with no target of its own is refused before stdin is read, so its key never replaces the shared one", async () => {
  const { runner, run } = kubectl();
  const stdin = vi.fn(async () => document);
  expect(
    await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository(environment),
        runner,
        stdin,
        "flag-service-db",
      ),
    ),
  ).toContain(
    "backup.databaseTargets in the vps overlay names no flag-service-db",
  );
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("a target whose Secret has the name of another database's password copy is refused before stdin is read, so a key never replaces a password", async () => {
  const { runner, run } = kubectl();
  const stdin = vi.fn(async () => document);
  const wrong = { ...flagger, credentials: { secret: "leads-db-backup" } };
  expect(
    await refusalOf(() =>
      writeBackupWriteCredential(
        fakeRepository({
          ...environment,
          backup: { ...backup, databaseTargets: [wrong] },
        }),
        runner,
        stdin,
        "flag-service-db",
      ),
    ),
  ).toContain("ends in -backup");
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});
