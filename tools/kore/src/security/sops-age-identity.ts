import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isAgeRecipient } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export interface AgeIdentitySource {
  name: string;
  text: string;
}

export function defaultSopsKeyFile(): string {
  const configHome =
    process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(configHome, "sops", "age", "keys.txt");
}

async function readKeyFile(path: string): Promise<string | undefined> {
  return await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  });
}

export async function ageIdentitySources(): Promise<AgeIdentitySource[]> {
  const sources: AgeIdentitySource[] = [];
  if (process.env.SOPS_AGE_KEY) {
    sources.push({ name: "SOPS_AGE_KEY", text: process.env.SOPS_AGE_KEY });
  }
  const paths = [process.env.SOPS_AGE_KEY_FILE, defaultSopsKeyFile()];
  for (const path of new Set(paths)) {
    const text = path ? await readKeyFile(path) : undefined;
    if (path && text !== undefined) {
      sources.push({ name: path, text });
    }
  }
  return sources;
}

async function publicKeysOf(
  runner: Runner,
  source: AgeIdentitySource,
): Promise<string[]> {
  const { stdout } = await runner
    .run("age-keygen", ["-y"], { capture: true, input: source.text })
    .catch(() => ({ stdout: "" }));
  const keys = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(isAgeRecipient);
  if (keys.length === 0) {
    throw new Error(
      `cannot read the public age key of ${source.name}: age-keygen -y failed or printed no public key. Check that age-keygen is on the PATH and that ${source.name} holds an age identity, then rerun kore local up.`,
    );
  }
  return keys;
}

export async function identityRecipients(
  runner: Runner,
  sources: readonly AgeIdentitySource[],
): Promise<Set<string>> {
  const recipients = new Set<string>();
  for (const source of sources) {
    for (const key of await publicKeysOf(runner, source)) {
      recipients.add(key);
    }
  }
  return recipients;
}

export async function sopsFileRecipients(path: string): Promise<string[]> {
  const { parse } = await import("yaml");
  let document: { sops?: { age?: { recipient?: unknown }[] } } | null;
  try {
    document = parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(
      `cannot read the sops metadata of ${path}: ${String(error)}. Check that the file is a sops-encrypted YAML file, then rerun kore local up.`,
    );
  }
  return (document?.sops?.age ?? []).flatMap((entry) =>
    typeof entry.recipient === "string" && isAgeRecipient(entry.recipient)
      ? [entry.recipient]
      : [],
  );
}
