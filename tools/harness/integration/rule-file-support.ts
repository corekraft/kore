import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RULE_FILE } from "../src/evidence/scan.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export async function copyRuleFile(root: string): Promise<void> {
  const target = join(root, RULE_FILE);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(repo, RULE_FILE), target);
}
