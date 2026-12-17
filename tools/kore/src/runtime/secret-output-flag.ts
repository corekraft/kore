import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const SECRET_OUTPUT_FLAG = "secret-output-check";

export async function secretOutputOn(root: string): Promise<boolean> {
  try {
    const overlay = JSON.parse(
      await readFile(
        join(root, "infra", "environments", "local", "environment.yaml"),
        "utf8",
      ),
    ) as { features?: Record<string, unknown> };
    return overlay.features?.[SECRET_OUTPUT_FLAG] === true;
  } catch {
    return false;
  }
}
