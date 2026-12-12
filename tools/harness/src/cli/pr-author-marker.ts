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
  withoutSender,
} from "../sender/index.js";

const WRITER = "writer";

export interface WriterAuthor {
  readonly session: string;
  readonly model: string;
}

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

export function withAuthorLine(body: string, author: WriterAuthor): string {
  if (readAuthors(body).some((line) => line.session === author.session)) {
    return body;
  }
  const [sender, ...rest] = body.split("\n");
  return [sender, authorMarker(author), ...rest].join("\n");
}

export function evidenceSigned(
  env: Parameters<typeof signedBody>[0],
  body: string,
  author: WriterAuthor | undefined,
): ReturnType<typeof signedBody> {
  const kept = author === undefined ? body : withAuthorLine(body, author);
  return signedBody(env, "pr evidence", withoutSender(kept));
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
  return withAuthorLine(body, { session, model });
}

export async function writerAuthorOf({
  deps,
}: CommandContext): Promise<WriterAuthor | undefined> {
  const role = deps.env[ROLE_VARIABLE] ?? "";
  const session = deps.env[NAME_VARIABLE] ?? "";
  const model = deps.env[MODEL_VARIABLE] ?? "";
  if (role !== WRITER || session === "" || model === "") {
    return undefined;
  }
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return undefined;
  }
  const flagOn =
    (await lightPathOn(deps.fs, main)) ||
    (await loopSelfChangeOn(deps.fs, main));
  return flagOn ? { session, model } : undefined;
}
