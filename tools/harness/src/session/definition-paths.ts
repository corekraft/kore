import { posix } from "node:path";

const DEFINITIONS = [".claude", ".mcp.json"];

export type GitText = (args: readonly string[]) => Promise<string>;

export async function definitionPaths(
  git: GitText,
  base: string,
): Promise<string[]> {
  const listing = await git(["ls-tree", "-r", base, "--", ".claude"]);
  const folders = new Set<string>();
  for (const row of listing.split("\n")) {
    const [meta = "", path = ""] = row.split("\t");
    if (meta.startsWith("120000 ")) {
      const target = await git(["cat-file", "blob", meta.split(" ")[2] ?? ""]);
      folders.add(posix.join(posix.dirname(path), target).split("/")[0] ?? "");
    }
  }
  return [...DEFINITIONS, ...folders];
}
