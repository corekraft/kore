import { ProductsError } from "../products/index.js";
import type { CommandContext } from "../runtime/index.js";

const FAILED = 1;

export function repoOf(
  options: CommandContext["options"],
  why: string,
): string {
  const value = options["repo"];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ProductsError(
      `Missing --repo: ${why} Rerun with --repo <owner/name>.`,
    );
  }
  return value.trim();
}

export async function guardRefusals(
  context: CommandContext,
  run: (context: CommandContext) => Promise<number>,
): Promise<number> {
  try {
    return await run(context);
  } catch (error) {
    if (!(error instanceof ProductsError)) {
      throw error;
    }
    const { deps, json } = context;
    deps.stderr(
      json
        ? `${JSON.stringify({ error: error.message })}\n`
        : `${error.message}\n`,
    );
    return FAILED;
  }
}
