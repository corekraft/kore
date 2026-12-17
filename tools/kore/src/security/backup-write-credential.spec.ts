import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./security-support.js";
import { writeBackupWriteCredential } from "./backup-write-credential.js";

const ID = "AKIA-TEST-WRITE-ID";
const SECRET = "test-write-secret-value";
const document = JSON.stringify({
  AWS_ACCESS_KEY_ID: ID,
  AWS_SECRET_ACCESS_KEY: SECRET,
});

const repository = fakeRepository({
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
  features: { "database-backups": true },
  backup: {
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
  },
});

const offRepository = fakeRepository({
  ...repository.environment,
  features: { "database-backups": false },
});

const noTargetRepository = fakeRepository({
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
  features: { "database-backups": true },
});

function readStdin(input: string = document) {
  return vi.fn(async () => input);
}

function kubectlWithSecret(exists: boolean) {
  return fakeRunner((command, args) =>
    command === "kubectl" && args.includes("get") && exists
      ? "secret/backup-write"
      : "",
  );
}

function applyCall(run: ReturnType<typeof kubectlWithSecret>["run"]) {
  const call = run.mock.calls.find(([, args]) => args.includes("apply"));
  if (call === undefined) {
    throw new Error("no kubectl apply was run");
  }
  return call;
}

async function refusalOf(operation: () => Promise<unknown>): Promise<string> {
  try {
    await operation();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("the operation did not refuse");
}

let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  consoleSpies = ["log", "info", "warn", "error"].map((method) =>
    vi.spyOn(console, method as "log").mockImplementation(() => {}),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("refuses while database-backups is off, before reading stdin or running kubectl", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const stdin = readStdin();
  const message = await refusalOf(() =>
    writeBackupWriteCredential(offRepository, runner, stdin),
  );
  expect(message).toContain("database-backups is off in vps");
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("refuses an environment with no backup.target, before reading stdin", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const stdin = readStdin();
  const message = await refusalOf(() =>
    writeBackupWriteCredential(noTargetRepository, runner, stdin),
  );
  expect(message).toContain("no backup.target is declared for vps");
  expect(stdin).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("applies the Secret with kubectl apply --server-side, a field manager and --filename=-", async () => {
  const { runner, run } = kubectlWithSecret(false);
  await writeBackupWriteCredential(repository, runner, readStdin());
  const [command, args, options] = applyCall(run);
  expect(command).toBe("kubectl");
  expect(args).toContain("--server-side");
  expect(args.some((arg) => arg.startsWith("--field-manager="))).toBe(true);
  expect(args).toContain("--filename=-");
  expect(args).not.toContain("--client");
  expect(args).toEqual(
    expect.arrayContaining([
      "--context",
      "kore-vps",
      "--namespace",
      "kore-backup",
    ]),
  );
  expect(options).toMatchObject({ capture: true });
});

test("sends the Secret manifest on stdin, named backup-write in kore-backup, with exactly the two keys", async () => {
  const { runner, run } = kubectlWithSecret(false);
  await writeBackupWriteCredential(repository, runner, readStdin());
  const [, , options] = applyCall(run);
  const manifest = JSON.parse(options!.input!);
  expect(manifest).toMatchObject({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "backup-write", namespace: "kore-backup" },
    type: "Opaque",
  });
  expect(Object.keys(manifest.stringData).sort()).toEqual([
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
  ]);
  expect(manifest.stringData).toEqual({
    AWS_ACCESS_KEY_ID: ID,
    AWS_SECRET_ACCESS_KEY: SECRET,
  });
});

test("puts no value in any argument of any kubectl call", async () => {
  const { runner, run } = kubectlWithSecret(false);
  await writeBackupWriteCredential(repository, runner, readStdin());
  expect(run).toHaveBeenCalledTimes(2);
  const args = JSON.stringify(run.mock.calls.map(([, argv]) => argv));
  expect(args).not.toContain(ID);
  expect(args).not.toContain(SECRET);
});

test("writes no value to the console", async () => {
  const { runner } = kubectlWithSecret(false);
  await writeBackupWriteCredential(repository, runner, readStdin());
  const logged = consoleSpies.flatMap((spy) => spy.mock.calls).join("\n");
  expect(logged).not.toContain(ID);
  expect(logged).not.toContain(SECRET);
});

test("reports created when no Secret exists, and updated when one does", async () => {
  const created = await writeBackupWriteCredential(
    repository,
    kubectlWithSecret(false).runner,
    readStdin(),
  );
  const updated = await writeBackupWriteCredential(
    repository,
    kubectlWithSecret(true).runner,
    readStdin(),
  );
  expect(created).toEqual({
    status: "created",
    secret: "backup-write",
    namespace: "kore-backup",
  });
  expect(updated).toEqual({
    status: "updated",
    secret: "backup-write",
    namespace: "kore-backup",
  });
});

test("refuses input that is not one JSON document, and the error holds no value", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      repository,
      runner,
      readStdin(`${SECRET} is not json`),
    ),
  );
  expect(message).toContain("not one JSON document");
  expect(message).not.toContain(SECRET);
  expect(run).not.toHaveBeenCalled();
});

test("refuses a document with a key missing, and names the key but not a value", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      repository,
      runner,
      readStdin(JSON.stringify({ AWS_ACCESS_KEY_ID: ID })),
    ),
  );
  expect(message).toContain("AWS_SECRET_ACCESS_KEY");
  expect(message).not.toContain(ID);
  expect(run).not.toHaveBeenCalled();
});

test("refuses a document with an extra key, and names the key", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      repository,
      runner,
      readStdin(
        JSON.stringify({
          AWS_ACCESS_KEY_ID: ID,
          AWS_SECRET_ACCESS_KEY: SECRET,
          EXTRA: "x",
        }),
      ),
    ),
  );
  expect(message).toContain("EXTRA");
  expect(message).not.toContain(SECRET);
  expect(run).not.toHaveBeenCalled();
});

test("refuses an empty key value, and names the key", async () => {
  const { runner, run } = kubectlWithSecret(false);
  const message = await refusalOf(() =>
    writeBackupWriteCredential(
      repository,
      runner,
      readStdin(
        JSON.stringify({ AWS_ACCESS_KEY_ID: ID, AWS_SECRET_ACCESS_KEY: "" }),
      ),
    ),
  );
  expect(message).toContain("AWS_SECRET_ACCESS_KEY");
  expect(run).not.toHaveBeenCalled();
});

test("redacts a value that kubectl echoes in its error", async () => {
  const run = vi.fn(async () => {
    throw new Error(`kubectl rejected ${SECRET}`);
  });
  const message = await refusalOf(() =>
    writeBackupWriteCredential(repository, { run } as never, readStdin()),
  );
  expect(message).not.toContain(SECRET);
});
