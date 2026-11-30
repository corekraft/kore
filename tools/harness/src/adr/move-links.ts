// The link rewrite of a domain move: points every Markdown link to a moved ADR at its new path, and rebases the relative links of an ADR that moves (#2315).
// ADR: 0193

import { posix } from "node:path";

/** One Markdown file's rewrite: where its links were written from, where it lives after the move, and the ADRs that moved. */
export interface LinkRewrite {
  /** The file's path when its relative links were written: its old path, for an ADR that moves. */
  from: string;
  /** The file's path after the move: the same as `from` for a file that stays. */
  to: string;
  /** Each moved ADR's old repository path, mapped to its new one. */
  moved: ReadonlyMap<string, string>;
}

// An inline link or image: its label, its target and an optional quoted title, as kb-check reads it.
const INLINE = /\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g;
// A reference definition: up to three spaces, the label, a colon, the target and the rest of the line.
const REFERENCE = /^( {0,3}\[[^\]]+\]:[ \t]*)(\S+)(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const SUPERSEDED_BY = /^(superseded-by:\s*)(\S+)(\s*)$/;

/** Whether a link target names a scheme or a host, rather than a path in the repository. */
function isExternal(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");
}

/** A link target resolved from the folder of `file`, or null when it leaves the repository. */
function resolved(file: string, target: string): string | null {
  const joined = posix.normalize(posix.join(posix.dirname(file), target));
  if (joined === ".." || joined.startsWith("../")) {
    return null;
  }
  return joined.replace(/\/$/, "") || ".";
}

/** The relative link to `path` from the folder of `file`. */
function relative(file: string, path: string): string {
  return posix.relative(posix.dirname(file), path) || ".";
}

/** A relative link target's replacement and the repository path it named, or null when it stays as written. */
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

/** A label that shows the linked path in code, as an index entry does, shows the new path. */
function relabel(label: string, old: string, now: string): string {
  return label === `\`${old}\`` ? `\`${now}\`` : label;
}

/** The line with every inline link outside inline code rewritten. */
function inlineLinks(line: string, rewrite: LinkRewrite): string {
  // Inline code is blanked to equal length, so a match's offsets still fit the line.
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
    // The label is read from the line itself, since a path label is inline code.
    const label = line.slice(start + 1, start + 1 + (match[1] ?? "").length);
    out += `${line.slice(last, start)}[${relabel(label, next.old, next.now)}](${next.target}${title})`;
    last = start + whole.length;
  }
  return out + line.slice(last);
}

/** The line rewritten: a reference definition's target, or else its inline links. */
function proseLine(line: string, rewrite: LinkRewrite): string {
  const reference = REFERENCE.exec(line);
  if (reference) {
    const [, head = "", raw = "", rest = ""] = reference;
    const next = retarget(raw, rewrite);
    return next === null ? line : `${head}${next.target}${rest}`;
  }
  return inlineLinks(line, rewrite);
}

/** A front matter superseded-by line, which names a repository path, pointed at the moved ADR. */
function frontMatterLine(line: string, rewrite: LinkRewrite): string {
  const match = SUPERSEDED_BY.exec(line);
  const now = match ? rewrite.moved.get(match[2] ?? "") : undefined;
  return match && now !== undefined
    ? `${match[1] ?? ""}${now}${match[3] ?? ""}`
    : line;
}

/**
 * One Markdown file's text with its links rewritten for a move. Every relative
 * link, inline or by reference, is resolved from the folder of `from`; a link to
 * a moved ADR points at its new path, and when the file itself moves every
 * relative link is rebased onto the folder of `to`. A label that shows the old
 * path in code shows the new one, and a front matter superseded-by names the new
 * path. Links in fenced code and inline code, external links, anchor-only links
 * and links that leave the repository stay exactly as written. Pure.
 */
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
