import { posix } from "node:path";

export interface LinkRewrite {
  from: string;
  to: string;
  moved: ReadonlyMap<string, string>;
}

const INLINE = /\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g;
const REFERENCE = /^( {0,3}\[[^\]]+\]:[ \t]*)(\S+)(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const SUPERSEDED_BY = /^(superseded-by:\s*)(\S+)(\s*)$/;

function isExternal(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");
}

function resolved(file: string, target: string): string | null {
  const joined = posix.normalize(posix.join(posix.dirname(file), target));
  if (joined === ".." || joined.startsWith("../")) {
    return null;
  }
  return joined.replace(/\/$/, "") || ".";
}

function relative(file: string, path: string): string {
  return posix.relative(posix.dirname(file), path) || ".";
}

function retarget(
  raw: string,
  rewrite: LinkRewrite,
): { target: string; old: string; now: string } | null {
  if (isExternal(raw)) {
    return null;
  }
  const hash = raw.indexOf("#");
  const path = hash === -1 ? raw : raw.slice(0, hash);
  if (path === "") {
    return null;
  }
  const old = resolved(rewrite.from, decodeURI(path));
  if (old === null) {
    return null;
  }
  const now = rewrite.moved.get(old) ?? old;
  if (now === old && rewrite.from === rewrite.to) {
    return null;
  }
  const anchor = hash === -1 ? "" : raw.slice(hash);
  return { target: `${relative(rewrite.to, now)}${anchor}`, old, now };
}

function relabel(label: string, old: string, now: string): string {
  return label === `\`${old}\`` ? `\`${now}\`` : label;
}

function inlineLinks(line: string, rewrite: LinkRewrite): string {
  const prose = line.replace(/`[^`]*`/g, (code) => " ".repeat(code.length));
  let out = "";
  let last = 0;
  for (const match of prose.matchAll(INLINE)) {
    const start = match.index;
    const [whole, , raw = "", title = ""] = match;
    const next = retarget(raw, rewrite);
    if (next === null) {
      continue;
    }
    const label = line.slice(start + 1, start + 1 + (match[1] ?? "").length);
    out += `${line.slice(last, start)}[${relabel(label, next.old, next.now)}](${next.target}${title})`;
    last = start + whole.length;
  }
  return out + line.slice(last);
}

function proseLine(line: string, rewrite: LinkRewrite): string {
  const reference = REFERENCE.exec(line);
  if (reference) {
    const [, head = "", raw = "", rest = ""] = reference;
    const next = retarget(raw, rewrite);
    return next === null ? line : `${head}${next.target}${rest}`;
  }
  return inlineLinks(line, rewrite);
}

function frontMatterLine(line: string, rewrite: LinkRewrite): string {
  const match = SUPERSEDED_BY.exec(line);
  const now = match ? rewrite.moved.get(match[2] ?? "") : undefined;
  return match && now !== undefined
    ? `${match[1] ?? ""}${now}${match[3] ?? ""}`
    : line;
}

export function rewriteLinks(text: string, rewrite: LinkRewrite): string {
  const lines = text.split("\n");
  let fence: string | null = null;
  let frontMatter = lines[0] === "---";
  return lines
    .map((line, index) => {
      if (frontMatter && index > 0 && line === "---") {
        frontMatter = false;
        return line;
      }
      if (frontMatter) {
        return frontMatterLine(line, rewrite);
      }
      const opener = FENCE.exec(line)?.[1];
      if (fence !== null) {
        fence = opener === fence ? null : fence;
        return line;
      }
      if (opener !== undefined) {
        fence = opener;
        return line;
      }
      return proseLine(line, rewrite);
    })
    .join("\n");
}
