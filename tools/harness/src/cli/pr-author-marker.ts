import { renderWriterMarker } from "../decision/index.js";
import { JudgeError, loopSelfChangeOn } from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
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

export async function withAuthorMarker(
  { deps }: CommandContext,
  body: string,
  idea: string | undefined,
): Promise<string> {
  const role = deps.env[ROLE_VARIABLE] ?? "";
  const session = deps.env[NAME_VARIABLE] ?? "";
  const model = deps.env[MODEL_VARIABLE] ?? "";
  if (idea === undefined || role === "" || session === "" || model === "") {
    return body;
  }
  const main = await bundleMainRoot(deps);
  if (main === undefined || !(await loopSelfChangeOn(deps.fs, main))) {
    return body;
  }
  const [sender, ...rest] = body.split("\n");
  return [sender, renderWriterMarker({ role, session, model }), ...rest].join(
    "\n",
  );
}
