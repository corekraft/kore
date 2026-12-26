import { type ExecFileException, execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const STREAM = join(
  ROOT,
  "infra/hosts/vps/roles/agents/files/kore-ledger-stream.py",
);
const SOPS = join(ROOT, ".sops.yaml");

const FAKE_AGE = [
  "#!/bin/sh",
  'printf \'%s\\n\' "$@" > "$AGE_ARGS"',
  'if [ -n "$AGE_EARLY" ]; then exit 1; fi',
  'if [ -n "$AGE_FAIL" ]; then cat > /dev/null; exit 1; fi',
  'if [ -n "$AGE_TRUNCATE" ]; then : > "$AGE_TRUNCATE"; fi',
  "cat",
].join("\n");

export type Result = { code: number; stdout: Buffer; stderr: string };

function exitCode(error: ExecFileException | null): number {
  if (error === null) {
    return 0;
  }
  return typeof error.code === "number" ? error.code : 1;
}

export function runStream(
  args: string[],
  env: Record<string, string>,
): Promise<Result> {
  return new Promise((done) => {
    execFile(
      "python3",
      [STREAM, ...args],
      { env, encoding: "buffer" },
      (error, stdout, stderr) => {
        done({
          code: exitCode(error),
          stdout,
          stderr: stderr.toString(),
        });
      },
    );
  });
}

export async function prodRecipients(): Promise<string[]> {
  const text = await readFile(SOPS, "utf8");
  const rule = text
    .split("\n  - path_regex: ")
    .find((block) => block.includes("environments/prod/secrets"));
  const line = rule
    ?.split("\n")
    .find((candidate) => candidate.trimStart().startsWith("age: "));
  if (line === undefined) {
    throw new Error("the prod rule of .sops.yaml has no age line");
  }
  return line.trim().slice("age: ".length).split(",");
}

export async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export type Fixture = {
  dir: string;
  env: Record<string, string>;
  ledger: string;
  note: string;
  ageArgs: string;
};

export async function fixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-pull-stream-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "age"), `${FAKE_AGE}\n`);
  await chmod(join(bin, "age"), 0o755);
  await mkdir(join(dir, "state"));
  const ageArgs = join(dir, "age-args");
  return {
    dir,
    ledger: join(dir, "ledger.jsonl"),
    note: join(dir, "state", "last-pull"),
    ageArgs,
    env: { PATH: `${bin}:${process.env.PATH ?? ""}`, AGE_ARGS: ageArgs },
  };
}
