import { resolve } from "node:path";

export interface TextOption {
  readonly name: string;
  readonly value: string;
  readonly noun: string;
  readonly rerun: string;
}

export interface TextOptionValues {
  readonly inline: string | boolean | undefined;
  readonly file: string | boolean | undefined;
}

export interface TextOptionSource {
  readonly fs: { readFile(path: string): Promise<string> };
  readonly cwd: string;
}

export type TextOptionResult =
  { readonly text: string } | { readonly error: string };

const UNREADABLE_CODES = ["EACCES", "EPERM", "EISDIR"];

export async function readTextOption(
  option: TextOption,
  values: TextOptionValues,
  source: TextOptionSource,
): Promise<TextOptionResult> {
  const { name, noun, rerun } = option;
  const inline =
    typeof values.inline === "string" && values.inline !== ""
      ? values.inline
      : undefined;
  if (values.file === undefined) {
    return { text: inline ?? "" };
  }
  if (inline !== undefined) {
    return {
      error: `--${name} and --${name}-file together are refused. Pass the text with --${name} ${option.value} or the path with --${name}-file <path>, not both.`,
    };
  }
  if (typeof values.file !== "string" || values.file === "") {
    return {
      error: `--${name}-file needs the path to a file that holds the ${noun}. Write the ${noun} with the Write tool, then pass its path as --${name}-file <path>.`,
    };
  }
  const path = values.file;
  let text: string;
  try {
    text = await source.fs.readFile(resolve(source.cwd, path));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return {
        error: `--${name}-file ${path} does not exist. Write the ${noun} to that path with the Write tool, then rerun ${rerun}.`,
      };
    }
    if (code !== undefined && UNREADABLE_CODES.includes(code)) {
      return {
        error: `--${name}-file ${path} cannot be read (${code}). Make the file readable or write the ${noun} to it again with the Write tool, then rerun ${rerun}.`,
      };
    }
    throw error;
  }
  if (text.trim() === "") {
    return {
      error: `--${name}-file ${path} is empty. Write the ${noun} into it with the Write tool, then rerun ${rerun}.`,
    };
  }
  return { text };
}
