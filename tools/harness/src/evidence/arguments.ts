import { JudgeError } from "../judge/index.js";

export interface EvidenceArguments {
  commands: string[];
  tests: string[];
  diagram?: string;
}

const LIST_FORM =
  'The evidence workflow arguments must be one JSON list of strings, such as ["--run","npm test"]. Fix the list and rerun harness pr evidence.';

const refuse = (message: string): never => {
  throw new JudgeError(message);
};

const OPTIONS = ["--run", "--test", "--diagram"] as const;

type Option = (typeof OPTIONS)[number];

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function listOf(text: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return refuse(LIST_FORM);
  }
  return isStrings(parsed) ? parsed : refuse(LIST_FORM);
}

function optionAt(list: readonly string[], at: number): Option {
  const found = OPTIONS.find((option) => option === list[at]);
  return found === undefined
    ? refuse(
        `The evidence workflow accepts only --run, --test and --diagram, each followed by its value, and refuses ${JSON.stringify(list[at])}. Remove it and rerun harness pr evidence.`,
      )
    : found;
}

function valueAfter(
  list: readonly string[],
  at: number,
  option: Option,
): string {
  const value = list[at + 1];
  return value === undefined || value === ""
    ? refuse(
        `The evidence workflow needs a value after ${option} and found ${value === undefined ? "the end of the list" : "an empty one"}. Add the value and rerun harness pr evidence.`,
      )
    : value;
}

export function evidenceArguments(text: string): EvidenceArguments {
  const list = listOf(text);
  const commands: string[] = [];
  const tests: string[] = [];
  let diagram: string | undefined;
  for (let at = 0; at < list.length; at += 2) {
    const option = optionAt(list, at);
    const value = valueAfter(list, at, option);
    if (option === "--run") {
      commands.push(value);
    } else if (option === "--test") {
      tests.push(value);
    } else if (diagram === undefined) {
      diagram = value;
    } else {
      refuse(
        "The evidence workflow accepts one --diagram, and found a second. Remove it and rerun harness pr evidence.",
      );
    }
  }
  if (commands.length === 0) {
    refuse(
      "The evidence workflow needs at least one --run. Add one and rerun harness pr evidence.",
    );
  }
  return { commands, tests, ...(diagram === undefined ? {} : { diagram }) };
}
