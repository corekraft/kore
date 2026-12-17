import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const SECRET_OUTPUT_FLAG = "secret-output-check";

export async function secretOutputOn(root: string): Promise<boolean> {
  const path = join(root, "infra", "environments", "local", "environment.yaml");
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw new Error(
      `Cannot read ${path}, so the secret-output-check flag cannot be read. Fix the file's permissions, then rerun. Cause: ${(error as Error).message}`,
    );
  }
  let overlay: { features?: Record<string, unknown> };
  try {
    overlay = JSON.parse(text) as { features?: Record<string, unknown> };
  } catch (error) {
    throw new Error(
      `${path} is not valid JSON, so the secret-output-check flag cannot be read. Fix the file, then rerun. Cause: ${(error as Error).message}`,
    );
  }
  return overlay.features?.[SECRET_OUTPUT_FLAG] === true;
}
