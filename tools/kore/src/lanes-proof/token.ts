import type { Runner } from "../runtime/index.js";
import {
  httpRefusal,
  identityUrl,
  notReached,
} from "./settings.js";

export async function lanesProofToken({
  runner,
  scopes,
  user,
}: {
  runner: Runner;
  scopes: string | undefined;
  user?: string | undefined;
}): Promise<string> {
  if (scopes === undefined || scopes.trim() === "") {
    throw new Error(
      "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
    );
  }
  const query = new URLSearchParams({ scope: scopes, ...(user ? { user } : {}) });
  try {
    const answered = await runner.run("curl", [
      "--fail-with-body",
      "--silent",
      "--show-error",
      "--max-time",
      "2",
      `${identityUrl}/token?${query}`,
    ]);
    return answered.stdout.trim();
  } catch (error) {
    const failed = error as { result?: { code: number; stdout: string } };
    if (failed.result?.code === httpRefusal) {
      throw new Error(failed.result.stdout.trim());
    }
    if (failed.result !== undefined && notReached.includes(failed.result.code)) {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `The identity mock did not answer at ${identityUrl}: ${cause}. Run \`kore lanes-proof up\` first, then run this command again.`,
      );
    }
    throw error;
  }
}
