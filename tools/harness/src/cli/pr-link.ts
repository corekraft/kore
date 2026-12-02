import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { NAME_VARIABLE, ROLE_VARIABLE } from "../sender/index.js";

const WRITER = "writer";
const PULL_REQUEST = /\/pull\/(\d+)\s*$/;
const NOT_RECORDED =
  "The pull request is open, but its link to the writer was not recorded";

export async function linkPullRequest(
  deps: CliDeps,
  url: string,
  idea: string,
): Promise<string | undefined> {
  if (deps.env[ROLE_VARIABLE] !== WRITER) {
    return undefined;
  }
  const name = deps.env[NAME_VARIABLE];
  const match = PULL_REQUEST.exec(url);
  if (match === null) {
    return `${NOT_RECORDED}: no pull request number in "${url}".`;
  }
  const main = await mainRoot(deps);
  if (main === undefined) {
    return `${NOT_RECORDED}: cannot find the main checkout to keep the ledger in.`;
  }
  try {
    const written = await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).record({
      source: "terminal",
      kind: "pr.linked",
      occurredAt: deps.clock.now().toISOString(),
      number: Number(match[1]),
      session: name,
      agent: name,
      idea,
    });
    return written.ok ? undefined : `${NOT_RECORDED}: ${written.message}`;
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code !== "string") {
      throw error;
    }
    return `${NOT_RECORDED}: ${(error as Error).message}`;
  }
}
