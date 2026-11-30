// What the products commands share: the repository a command names with --repo, and the
// report of a refusal the products domain names, with its fix (ADR 0193, #2283, #2284, #2286).
// `products apply`, `products check` and `products pr-paths` all read the same table through these.

import { ProductsError } from "../products/index.js";
import type { CommandContext } from "../runtime/index.js";

const FAILED = 1;

/** The repository a command names with --repo, which is never defaulted; `why` says what the command does to it. */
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

/** Reports a refusal this command names, with its fix, and exits 1; anything else is a bug and propagates. */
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
