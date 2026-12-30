import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, test } from "vitest";

const execFileAsync = promisify(execFile);
const script = fileURLToPath(
  new URL("../../scripts/openbao-owner-shares.sh", import.meta.url),
);
const jwt = ["eyJ", "owner", "fake"].join(".");
const token = ["hvs", "owner", "fake"].join(".");

const kubectlFake = `#!/bin/sh
printf '%s\\n' "$*" >> "$LOG_DIR/kubectl.log"
for arg in "$@"; do last="$arg"; done
case " $* " in
  *" create token "*) printf '%s\\n' "$FAKE_JWT"; exit 0 ;;
  *" exec "*) exec sh -c "$last" ;;
  *) exit 0 ;;
esac
`;

const baoFake = `#!/bin/sh
printf '%s\\n' "$*" >> "$LOG_DIR/bao.log"
if [ -f "$LOG_DIR/revoked" ]; then
  case "$*" in
    *"token lookup"*) exit 2 ;;
  esac
fi
case "$*" in
  *"auth/bootstrap/login"*)
    read -r jwt
    [ "$jwt" = "$FAKE_JWT" ] || exit 2
    printf '{"auth":{"client_token":"%s","lease_duration":600}}\\n' "$FAKE_TOKEN"
    exit 0 ;;
  *"sys/rotate/recovery/init"*)
    [ "$BAO_TOKEN" = "$FAKE_TOKEN" ] || exit 2
    if [ -n "\${FAKE_SHARES_EXIST:-}" ]; then printf '{"keys_base64":[]}\\n'; exit 0; fi
    field=keys_base64
    case "$*" in *pgp_keys=*) field=keys ;; esac
    printf '{"%s":["share-secret-1","share-secret-2","share-secret-3","share-secret-4","share-secret-5"]}\\n' "$field"
    exit 0 ;;
  *"auth disable bootstrap"*)
    [ "$BAO_TOKEN" = "$FAKE_TOKEN" ] || exit 2
    touch "$LOG_DIR/revoked"
    exit 0 ;;
  *"token lookup"*)
    [ "$BAO_TOKEN" = "$FAKE_TOKEN" ] || exit 2
    exit 0 ;;
esac
exit 0
`;

interface Run {
  code: number;
  stdout: string;
  stderr: string;
  log: string;
}

async function writeExecutable(path: string, text: string): Promise<void> {
  await writeFile(path, text);
  await chmod(path, 0o755);
}

async function runOwnerScript(
  args: string[],
  options: { sharesExist?: boolean } = {},
): Promise<Run & { dir: string }> {
  const dir = await mkdtemp(join(tmpdir(), "owner-shares-"));
  const bin = join(dir, "bin");
  const log = join(dir, "log");
  await mkdir(bin);
  await mkdir(log);
  await writeExecutable(join(bin, "kubectl"), kubectlFake);
  await writeExecutable(join(bin, "bao"), baoFake);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    LOG_DIR: log,
    FAKE_JWT: jwt,
    FAKE_TOKEN: token,
  };
  if (options.sharesExist) {
    env.FAKE_SHARES_EXIST = "1";
  }
  try {
    const { stdout, stderr } = await execFileAsync("bash", [script, ...args], {
      env,
    });
    return { code: 0, stdout, stderr, log, dir };
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string };
    return {
      code: failure.code ?? -1,
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? "",
      log,
      dir,
    };
  }
}

async function logOf(log: string, name: string): Promise<string> {
  return readFile(join(log, name), "utf8").catch(() => "");
}

describe("openbao-owner-shares.sh", () => {
  test("refuses a context other than kore-local and kore-nonprod before any command runs", async () => {
    const run = await runOwnerScript(["kore-prod"]);

    expect(run.code).toBe(2);
    expect(run.stderr).toMatch(/No context named kore-prod/);
    expect(await logOf(run.log, "kubectl.log")).toBe("");
  });

  test("refuses a run with no context name, with the usage", async () => {
    const run = await runOwnerScript([]);

    expect(run.code).toBe(2);
    expect(run.stderr).toMatch(/usage:/);
  });

  test("refuses a public key file that cannot be read, before any command runs", async () => {
    const run = await runOwnerScript(["kore-local", "/no/such/owner-key.gpg"]);

    expect(run.code).toBe(2);
    expect(run.stderr).toMatch(/cannot be read/);
    expect(await logOf(run.log, "kubectl.log")).toBe("");
  });

  test("prints the count only on kore-local", async () => {
    const run = await runOwnerScript(["kore-local"]);

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(/5 recovery shares made; none printed/);
    expect(run.stdout).not.toContain("share-secret");
  });

  test("prints the shares to the owner's window on kore-nonprod, and runs on that context", async () => {
    const run = await runOwnerScript(["kore-nonprod"]);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("share-secret-1");
    expect(await logOf(run.log, "kubectl.log")).toContain(
      "--context kore-nonprod",
    );
  });

  test("keeps the token and the JWT out of every command's arguments", async () => {
    const run = await runOwnerScript(["kore-local"]);

    expect(run.code).toBe(0);
    for (const name of ["kubectl.log", "bao.log"]) {
      const text = await logOf(run.log, name);
      expect(text).not.toContain(token);
      expect(text).not.toContain(jwt);
    }
  });

  test("stops and says shares exist already when the answer holds no keys, and still removes the login", async () => {
    const run = await runOwnerScript(["kore-local"], { sharesExist: true });

    expect(run.code).toBe(1);
    expect(run.stderr).toMatch(/shares exist already/);
    expect(run.stderr).toMatch(/tell owner-main/);
    expect(await logOf(run.log, "bao.log")).toContain("auth disable bootstrap");
  });

  test("sends the owner's public key as pgp_keys, so the shares come back encrypted", async () => {
    const dir = await mkdtemp(join(tmpdir(), "owner-key-"));
    const keyFile = join(dir, "owner.gpg");
    await writeFile(keyFile, "public-key-bytes");
    const run = await runOwnerScript(["kore-local", keyFile]);

    expect(run.code).toBe(0);
    const encoded = Buffer.from("public-key-bytes").toString("base64");
    expect(await logOf(run.log, "bao.log")).toContain(`pgp_keys=${encoded}`);
  });

  test("removes the login and deletes the ServiceAccount, then shows the old token is refused", async () => {
    const run = await runOwnerScript(["kore-local"]);

    expect(run.code).toBe(0);
    expect(await logOf(run.log, "bao.log")).toContain("auth disable bootstrap");
    expect(await logOf(run.log, "kubectl.log")).toContain(
      "delete serviceaccount openbao-bootstrap",
    );
    expect(run.stdout).toMatch(/The old token is refused/);
  });
});
