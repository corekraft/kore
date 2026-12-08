import { createHash } from "node:crypto";
import type { FileSystem } from "../runtime/index.js";

const JUDGE_DIR = "tools/harness/src/judge";
const TEST_NAME = /\.(spec|test)\.ts$/;

export function isRuleSource(name: string): boolean {
  return name.endsWith(".ts") && !TEST_NAME.test(name);
}

export function digestOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export async function ruleFilesOf(
  fs: FileSystem,
  root: string,
): Promise<Record<string, string>> {
  const dir = `${root}/${JUDGE_DIR}`;
  const names = (await fs.readdir(dir)).filter(isRuleSource).sort();
  const entries = await Promise.all(
    names.map(
      async (name) =>
        [name, digestOf(await fs.readFile(`${dir}/${name}`))] as const,
    ),
  );
  return Object.fromEntries(entries);
}

export function ruleHashOf(files: Readonly<Record<string, string>>): string {
  const hash = createHash("sha256");
  for (const name of Object.keys(files).sort()) {
    hash.update(`${name}\0${files[name] ?? ""}\0`);
  }
  return hash.digest("hex");
}

export async function noneRuleOf(
  fs: FileSystem,
  root: string,
): Promise<string> {
  return ruleHashOf(await ruleFilesOf(fs, root));
}
