import { JudgeError } from "../judge/index.js";
import type { FileSystem } from "../runtime/index.js";
import { readTextOption } from "./text-option.js";

export interface PrBodyInput {
  inline: string | boolean | undefined;
  file: string | boolean | undefined;
}

export interface PrBodySource {
  fs: Pick<FileSystem, "readFile">;
  cwd: string;
}

export async function readPrBody(
  input: PrBodyInput,
  source: PrBodySource,
  rerun = "`harness pr open`",
): Promise<string> {
  const read = await readTextOption(
    {
      name: "body",
      value: "<summary>",
      noun: "body",
      rerun,
    },
    { inline: input.inline, file: input.file },
    source,
  );
  if ("error" in read) {
    throw new JudgeError(read.error);
  }
  return read.text;
}
