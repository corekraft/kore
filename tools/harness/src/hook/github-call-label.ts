const LABEL_LIMIT = 100;
const NAME_WORDS = 2;
const NUMBER_SEGMENT = /^\d+$/;
const CONTROL = /\p{Cc}/gu;

const VALUE_FLAGS = new Set([
  "-R",
  "--repo",
  "-X",
  "--method",
  "-H",
  "--header",
  "-f",
  "-F",
  "--field",
  "--raw-field",
  "-q",
  "--jq",
  "-t",
  "--template",
  "--input",
  "--hostname",
]);

function positionals(args: readonly string[]): string[] {
  const found: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string;
    if (arg.startsWith("-")) {
      if (VALUE_FLAGS.has(arg)) {
        index++;
      }
      continue;
    }
    found.push(arg);
  }
  return found;
}

const templated = (path: string): string =>
  (path.split("?")[0] ?? "")
    .split("/")
    .map((segment) => (NUMBER_SEGMENT.test(segment) ? ":number" : segment))
    .join("/");

function labelOf(words: string[]): string {
  if (words[0] !== "api") {
    return words.slice(0, NAME_WORDS).join(" ") || "gh";
  }
  const path = words[1];
  return path === undefined ? "api" : `api ${templated(path)}`;
}

export function ghCallLabel(args: readonly string[]): string {
  return labelOf(positionals(args)).replace(CONTROL, "").slice(0, LABEL_LIMIT);
}
