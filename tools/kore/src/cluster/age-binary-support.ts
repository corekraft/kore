import { execFileSync } from "node:child_process";
import {
  accessSync,
  constants,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export type AgeBinaryMode = "run" | "skip";

export type AgeKeypair = { identity: string; recipient: string };

const REQUIRED_BINARIES = ["age", "age-keygen"];

export function binaryOnPath(
  name: string,
  path = process.env.PATH ?? "",
): boolean {
  return path
    .split(delimiter)
    .filter((dir) => dir !== "")
    .some((dir) => {
      try {
        accessSync(join(dir, name), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}

export function ageBinaryMode(
  env: Record<string, string | undefined>,
  onPath: (name: string) => boolean,
): AgeBinaryMode {
  const missing = REQUIRED_BINARIES.filter((name) => !onPath(name));
  if (missing.length === 0) {
    return "run";
  }
  if (env.CI === undefined && onPath("age") === false) {
    return "skip";
  }
  throw new Error(
    `${missing.join(", ")} not found on the PATH, so the age round-trip spec cannot run. Add \`age\` to the install_args of this job in its workflow file, or put the age tool on the PATH, then run the job again.`,
  );
}

export function runAge(args: string[]): string {
  return execFileSync("age", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

export function makeThrowawayKeypair(dir: string): AgeKeypair {
  const identity = join(dir, "identity.txt");
  execFileSync("age-keygen", ["-o", identity], { stdio: "ignore" });
  const recipient = execFileSync("age-keygen", ["-y", identity], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
  return { identity, recipient };
}

export function makeScratchDir(): string {
  return mkdtempSync(join(tmpdir(), "age-binary-"));
}

export function removeScratchDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

export function sealAndOpen(
  plaintext: string,
  keypair: AgeKeypair,
  dir: string,
): string {
  const plain = join(dir, "plain.txt");
  const sealed = join(dir, "sealed.age");
  const opened = join(dir, "opened.txt");
  writeFileSync(plain, plaintext);
  runAge(["-r", keypair.recipient, "-o", sealed, plain]);
  runAge(["-d", "-i", keypair.identity, "-o", opened, sealed]);
  return readFileSync(opened, "utf8");
}
