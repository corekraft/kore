import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";

const COMPONENT = "kore-platform-config";
const CLUSTER_IP = "ClusterIP";
const TYPE_PATH = ["gateway", "service", "type"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorCode(error: unknown): unknown {
  return isRecord(error) ? error.code : undefined;
}

function valueAt(source: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (node, key) => (isRecord(node) ? node[key] : undefined),
    source,
  );
}

async function readJSON(root: string, file: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(join(root, file), "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

export async function gatewayDeclaresClusterIP(
  repository: Repository,
): Promise<boolean> {
  const files = repository.environment.componentValues?.[COMPONENT] ?? [];
  for (const file of files) {
    const source = await readJSON(repository.root, file);
    if (valueAt(source, TYPE_PATH) === CLUSTER_IP) {
      return true;
    }
  }
  return false;
}
