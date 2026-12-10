import { posix } from "node:path";
import { proseOf } from "./pr-open-prose.js";

const CODE_SPAN = /`[^`\n]*`/g;
const LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

export function linkPathsOf(body: string): string[] {
  const paths: string[] = [];
  for (const line of proseOf(body)) {
    for (const match of line.replace(CODE_SPAN, "").matchAll(LINK)) {
      const path = pathOf(match[1] ?? "");
      if (path !== undefined && !paths.includes(path)) {
        paths.push(path);
      }
    }
  }
  return paths;
}

function pathOf(target: string): string | undefined {
  if (EXTERNAL.test(target)) {
    return undefined;
  }
  const bare = target.replace(/[#?].*$/, "").replace(/^\/+/, "");
  if (bare === "") {
    return undefined;
  }
  return posix.normalize(bare).replace(/\/$/, "");
}
