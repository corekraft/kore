import type { Runner } from "../runtime/index.js";
import { LanesError, NoBdDatabaseError } from "./lanes-error.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whereField(output: string, key: string): unknown {
  try {
    const value: unknown = JSON.parse(output);
    return isRecord(value) ? value[key] : undefined;
  } catch {
    return undefined;
  }
}

export async function resolveBdDatabase(
  runner: Runner,
  root: string,
): Promise<string> {
  const done = await runner.run("bd", ["where", "--json"], { cwd: root });
  if (done.code !== 0) {
    const message = whereField(done.stdout, "message");
    const cause =
      typeof message === "string" && message !== ""
        ? message
        : done.stderr.trim() || "no output";
    throw new NoBdDatabaseError(
      `bd where found no database for ${root}: ${cause.replace(/\.$/, "")}. Point BEADS_DIR at the lanes database, or run bd init in the checkout, then rerun.`,
    );
  }
  const path = whereField(done.stdout, "database_path");
  if (typeof path !== "string" || path === "") {
    throw new LanesError(
      `bd where named no database path for ${root}; run bd where --json in the checkout to see what it reports, then rerun.`,
    );
  }
  return path;
}
