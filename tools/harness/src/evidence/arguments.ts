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

function listOf(text: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return refuse(LIST_FORM);
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === "string")
  ) {
    return refuse(LIST_FORM);
  }
  return parsed as string[];
}

export function evidenceArguments(text: string): EvidenceArguments {
  const list = listOf(text);
  const commands: string[] = [];
  const tests: string[] = [];
  let diagram: string | undefined;
  for (let at = 0; at < list.length; at += 2) {
    const option = list[at] as string;
    if (option !== "--run" && option !== "--test" && option !== "--diagram") {
      refuse(
        `The evidence workflow accepts only --run, --test and --diagram, each followed by its value, and refuses ${JSON.stringify(option)}. Remove it and rerun harness pr evidence.`,
      );
    }
    const value = list[at + 1];
    if (value === undefined || value === "") {
      refuse(
        `The evidence workflow needs a value after ${option} and found ${value === undefined ? "the end of the list" : "an empty one"}. Add the value and rerun harness pr evidence.`,
      );
    }
    if (option === "--run") {
      commands.push(value as string);
    } else if (option === "--test") {
      tests.push(value as string);
    } else if (diagram === undefined) {
      diagram = value as string;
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
