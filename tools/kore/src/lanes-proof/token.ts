import type { Runner } from "../runtime/index.js";
import { publishedAddress } from "./ports.js";
import {
  compose,
  composeFile,
  httpRefusal,
  identityUrl,
  notReached,
} from "./settings.js";

export async function lanesProofToken({
  root,
  runner,
  run,
  scopes,
  user,
}: {
  root?: string | undefined;
  runner: Runner;
  run?: string | undefined;
  scopes: string | undefined;
  user?: string | undefined;
}): Promise<string> {
  if (scopes === undefined || scopes.trim() === "") {
    throw new Error(
      "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
    );
  }
  const address =
    run === undefined
      ? identityUrl
      : await publishedAddress(
          (args) =>
            runner.run(compose, [
              "-p",
              run,
              "-f",
              composeFile(root ?? ""),
              ...args,
            ]),
          "identity",
          8081,
          `The run ${run} is not up. Start a run with \`kore lanes-proof up --beside\`, then pass the name it prints after --run.`,
        );
  const query = new URLSearchParams({ scope: scopes, ...(user ? { user } : {}) });
  try {
    const answered = await runner.run("curl", [
      "--fail-with-body",
      "--silent",
      "--show-error",
      "--max-time",
      "2",
      `${address}/token?${query}`,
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
        `The identity mock did not answer at ${address}: ${cause}. ${run === undefined ? "Run `kore lanes-proof up` first" : `Check that the run ${run} is up, or start a run with \`kore lanes-proof up --beside\``}, then run this command again.`,
      );
    }
    throw error;
  }
}
