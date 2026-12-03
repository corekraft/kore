import { join } from "node:path";

export function environmentStatePath(
  root: string,
  environment: string,
  file: string,
): string {
  return join(root, ".kore", "state", "environments", environment, file);
}
