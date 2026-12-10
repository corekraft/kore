import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { StopSwitch } from "./stop-switch.js";

export type ShadowVerdict = "current" | "accept" | "hold" | "stopped" | "error";

export interface HeldCommit {
  sha: string;
  reasons: string[];
}

export interface ShadowLine {
  time: string;
  installed: string | null;
  applied: string | null;
  head: string | null;
  stopSwitch: StopSwitch;
  verdict: ShadowVerdict;
  reasons: string[];
  held: HeldCommit[];
  heldCount: number;
  apply: string[];
}

export const RECORD_LIMIT = 2000;

export async function appendShadowLine(
  path: string,
  line: ShadowLine,
): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  const existing = await readRecord(path);
  const encoded = JSON.stringify(line);
  const lines = [...existing, encoded].slice(-RECORD_LIMIT);
  const temporary = `${path}.tmp`;
  await writeFile(temporary, `${lines.join("\n")}\n`);
  await rename(temporary, path);
  return encoded;
}

async function readRecord(path: string): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return [];
    }
    throw error;
  }
  return text.split("\n").filter((line) => line.trim() !== "");
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
