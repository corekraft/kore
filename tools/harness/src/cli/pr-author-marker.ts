import {
  authorMarker,
  JudgeError,
  lightPathOn,
  loopSelfChangeOn,
  readAuthors,
} from "../judge/index.js";
import {
  bundleMainRoot,
  type CommandContext,
  type FileSystem,
} from "../runtime/index.js";
import {
  MODEL_VARIABLE,
  NAME_VARIABLE,
  ROLE_VARIABLE,
  signedBody,
} from "../sender/index.js";

export async function openedBody(
  context: CommandContext,
  body: string,
  idea: string | undefined,
): Promise<string> {
  const signed = signedBody(context.deps.env, "pr open", body);
  if ("error" in signed) {
    throw new JudgeError(signed.error);
  }
  return withAuthorMarker(context, signed.body, idea);
}

async function markerWanted(
  fs: FileSystem,
  main: string,
  idea: string | undefined,
): Promise<boolean> {
  if (await lightPathOn(fs, main)) {
    return true;
  }
  return idea !== undefined && (await loopSelfChangeOn(fs, main));
}

export async function withAuthorMarker(
  { deps }: CommandContext,
  body: string,
  idea: string | undefined,
): Promise<string> {
  const role = deps.env[ROLE_VARIABLE] ?? "";
  const session = deps.env[NAME_VARIABLE] ?? "";
  const model = deps.env[MODEL_VARIABLE] ?? "";
  if (role === "" || session === "" || model === "") {
    return body;
  }
  const main = await bundleMainRoot(deps);
  if (main === undefined || !(await markerWanted(deps.fs, main, idea))) {
    return body;
  }
  if (readAuthors(body).some((author) => author.session === session)) {
    return body;
  }
  const [sender, ...rest] = body.split("\n");
  return [sender, authorMarker({ session, model }), ...rest].join("\n");
}
