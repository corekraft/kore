import { execFile, spawn } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect } from "vitest";
import {
  dockerStub,
  KORE_STUB,
  KUBECTL_STUB,
  MISE_STUB,
  ROLES_SQL,
  TABLES_SQL,
} from "./prod-database-export-proof-stubs-support.js";

const execFileAsync = promisify(execFile);
export const scriptPath = fileURLToPath(
  new URL("./prod-database-export-proof.sh", import.meta.url),
);
export const undercurrent = "kore-proof-undercurrent-db";
export const keycloak = "kore-proof-keycloak-db";

export interface Outcome {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Fixture {
  root: string;
  bin: string;
  identity: string;
  recipient: string;
  image17: string;
  image18: string;
}

export function docker(args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(stdout)
        : reject(new Error(`docker ${args[0]} exited ${code}: ${stderr}`)),
    );
    child.stdin.end(input ?? "");
  });
}

async function stub(bin: string, name: string, body: string): Promise<void> {
  const path = join(bin, name);
  await writeFile(path, body);
  await chmod(path, 0o755);
}

export async function startDatabase(
  name: string,
  image: string,
  major: number,
): Promise<void> {
  await removeContainer(name);
  await docker([
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "--network",
    "none",
    "--tmpfs",
    "/restore:rw,mode=1777",
    "--tmpfs",
    "/var/run/postgresql:rw,mode=1777",
    image,
    "sh",
    "-c",
    `export PATH=/usr/lib/postgresql/${major}/bin:$PATH; initdb -D /restore/data -U postgres -E UTF8 --locale=C >/dev/null && exec postgres -D /restore/data -c listen_addresses=`,
  ]);
  await waitForDatabase(name, image);
}

export async function waitForDatabase(
  name: string,
  image: string,
  attempts = 60,
): Promise<void> {
  let lastError = "";
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      await docker(["exec", name, "psql", "-At", "-c", "SELECT 1"]);
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  const cause = lastError.replace(/\s+/g, " ").trim() || "no attempt was made";
  throw new Error(
    `the fake database ${name} did not start: ${cause}. Next: check that Docker can start the pinned image, then run the spec again.`,
  );
}

async function fillDatabase(name: string): Promise<void> {
  await docker(
    ["exec", "-i", name, "psql", "-q", "-v", "ON_ERROR_STOP=1"],
    ROLES_SQL,
  );
  await docker(
    ["exec", "-i", name, "psql", "-q", "-d", "app", "-v", "ON_ERROR_STOP=1"],
    TABLES_SQL,
  );
}

export async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "prod-database-export-proof-"));
  const bin = join(root, "bin");
  await mkdir(bin);
  const identity = join(root, "identity.txt");
  await execFileAsync("age-keygen", ["-o", identity]);
  const { stdout } = await execFileAsync("age-keygen", ["-y", identity]);
  const { stdout: realDocker } = await execFileAsync("bash", [
    "-c",
    "command -v docker",
  ]);
  const source = await readFile(scriptPath, "utf8");
  const fixture: Fixture = {
    root,
    bin,
    identity,
    recipient: stdout.trim(),
    image17: source.match(/^IMG17=(\S+)$/m)?.[1] ?? "",
    image18: source.match(/^IMG18=(\S+)$/m)?.[1] ?? "",
  };
  await stub(bin, "mise", MISE_STUB);
  await stub(bin, "kubectl", KUBECTL_STUB);
  await stub(bin, "node", KORE_STUB);
  await stub(bin, "docker", dockerStub(realDocker.trim()));
  await startDatabase(undercurrent, fixture.image18, 18);
  await startDatabase(keycloak, fixture.image17, 17);
  await fillDatabase(undercurrent);
  await fillDatabase(keycloak);
  return fixture;
}

export async function resetDatabase(name: string): Promise<void> {
  await docker(
    ["exec", "-i", name, "psql", "-q", "-v", "ON_ERROR_STOP=1"],
    "DROP DATABASE app;\nCREATE DATABASE app OWNER app ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C';\n",
  );
  await docker(
    ["exec", "-i", name, "psql", "-q", "-d", "app", "-v", "ON_ERROR_STOP=1"],
    TABLES_SQL,
  );
}

export async function destroyFixture(fixture: Fixture): Promise<void> {
  await removeContainer(undercurrent);
  await removeContainer(keycloak);
  await rm(fixture.root, { recursive: true, force: true });
}

export async function scriptCopy(
  fixture: Fixture,
  runDir: string,
  edit: (source: string) => string = (source) => source,
): Promise<string> {
  const source = await readFile(scriptPath, "utf8");
  const swapped = edit(
    source.replace(/^RECIPIENTS=.*$/m, `RECIPIENTS="${fixture.recipient}"`),
  );
  const copy = join(runDir, "proof.sh");
  await writeFile(copy, swapped);
  return copy;
}

export async function runProof(
  fixture: Fixture,
  copy: string,
  runDir: string,
  extra: Record<string, string> = {},
  args: string[] = [fixture.identity, "run"],
): Promise<Outcome> {
  try {
    const { stdout, stderr } = await execFileAsync("bash", [copy, ...args], {
      cwd: runDir,
      env: {
        ...process.env,
        PATH: `${fixture.bin}:${process.env["PATH"] ?? ""}`,
        PROOF_RECIPIENT: fixture.recipient,
        DOCKER_LOG: join(runDir, "docker.log"),
        KORE_REAL_NODE: process.execPath,
        ...extra,
      },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr };
  }
}

export function newRunDir(fixture: Fixture): Promise<string> {
  return mkdtemp(join(fixture.root, "run-"));
}

export function copyContainers(): Promise<string> {
  return docker([
    "ps",
    "-a",
    "--filter",
    "name=kore-restore-proof",
    "--format",
    "{{.Names}}",
  ]);
}

export async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

export async function dockerLog(runDir: string): Promise<string> {
  return readFile(join(runDir, "docker.log"), "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return "";
      }
      throw error;
    },
  );
}

async function removeContainer(name: string): Promise<void> {
  await docker(["rm", "-f", name]).catch((error: Error) => {
    if (!/No such container/.test(error.message)) {
      throw error;
    }
  });
}

export function startLeftover(fixture: Fixture, name: string): Promise<string> {
  return docker([
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "--entrypoint",
    "sleep",
    fixture.image18,
    "600",
  ]);
}

export const marker = "row-marker-7f3a";

export async function containsMarker(runDir: string, outcome: Outcome) {
  const texts = [outcome.stdout, outcome.stderr];
  for (const file of await filesUnder(join(runDir, ".kore"))) {
    texts.push(await readFile(file, "utf8"));
  }
  return texts.some((text) => text.includes(marker));
}

export async function expectPrivateOutput(runDir: string): Promise<void> {
  const exportsDir = join(runDir, ".kore", "exports", "prod");
  const exports = await readdir(exportsDir);
  expect(exports.filter((file) => file.endsWith(".sql.age"))).toHaveLength(2);
  expect(exports).toHaveLength(4);
  for (const file of exports) {
    expect((await stat(join(exportsDir, file))).mode & 0o777).toBe(0o600);
  }
  for (const file of await filesUnder(join(runDir, ".kore", "proof-backup"))) {
    expect(await readFile(file, "utf8")).not.toMatch(/CREATE (TABLE|INDEX)/);
  }
}

export async function removeCopiesOf(runDir: string): Promise<void> {
  const names = new Set(
    (await dockerLog(runDir)).match(/kore-restore-proof-\d+/g) ?? [],
  );
  for (const name of names) {
    await removeContainer(name);
  }
}
