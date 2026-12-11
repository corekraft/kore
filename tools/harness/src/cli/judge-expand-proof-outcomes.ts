import { LOCAL_ENVIRONMENT } from "../flag/index.js";
import { outcomeSection } from "../idea/index.js";

export type Api = (args: readonly string[]) => Promise<string>;

const MAIN = "main";
const IDEAS = "docs/ideas";
const RAW = "Accept: application/vnd.github.raw";
const IDEA_FILES_JQ = '.[] | select(.type == "file") | .path';
const NAME = /"name"\s*:\s*"([^"]+)"/;
const FIELD = /^- ([A-Za-z]+):\s*(.*)$/;

function namesOn(lines: readonly string[], sign: "+" | "-"): string[] {
  return lines
    .filter((line) => line.startsWith(sign))
    .flatMap((line) => NAME.exec(line)?.[1] ?? []);
}

export function flagsAdded(patch: string): string[] | undefined {
  if (patch === "") {
    return undefined;
  }
  const lines = patch.split("\n");
  const removed = namesOn(lines, "-");
  return namesOn(lines, "+").filter((name) => !removed.includes(name));
}

function fieldsOf(section: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const line of section.split("\n")) {
    const match = FIELD.exec(line);
    if (match?.[1] !== undefined && !fields.has(match[1])) {
      fields.set(match[1], (match[2] ?? "").trim());
    }
  }
  return fields;
}

function encodedPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export async function verifiedFlagsOnMain(
  api: Api,
  repo: string,
): Promise<Set<string>> {
  const listing = await api([
    "api",
    `repos/${repo}/contents/${IDEAS}?ref=${MAIN}`,
    "--jq",
    IDEA_FILES_JQ,
  ]);
  const found = new Set<string>();
  for (const path of listing.split("\n").filter((line) => line !== "")) {
    const section = outcomeSection(
      await api([
        "api",
        "-H",
        RAW,
        `repos/${repo}/contents/${encodedPath(path)}?ref=${MAIN}`,
      ]),
    );
    if (section === undefined) {
      continue;
    }
    const fields = fieldsOf(section);
    const flag = fields.get("Flag");
    if (
      flag !== undefined &&
      fields.get("Kind") === "verification" &&
      fields.get("Result") === "confirmed" &&
      fields.get("Environment") === LOCAL_ENVIRONMENT
    ) {
      found.add(flag);
    }
  }
  return found;
}
