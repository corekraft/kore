import list from "./text-rules.json" with { type: "json" };

export type RecordKind = "lane" | "factory" | "snapshot" | "lane-subject";

interface Rule {
  name: string;
  group: string;
  records?: string[];
  inLinkPath?: boolean;
}

export const RULE_SHAPES: Record<string, RegExp> = {
  "at-sign": /@/u,
  ipv4: /(?<!\d)(?<!\d\.)(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\d)(?!\.\d)/u,
  ipv6: /(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6}::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?|::[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})(?!\w)(?!:\w)/iu,
  "home-path": /\/home\/|\/Users\/|~\//iu,
  "drive-path": /(?<![A-Za-z0-9])[A-Za-z]:\//u,
  "local-name": /[a-z0-9-]\.(?:internal|local|ts\.net)(?![\w-]|\.\w)/iu,
  "token-fragment": /ghp_|github_pat_|-----BEGIN/iu,
  "token-shape":
    /\bgh[opsur]_[A-Za-z0-9]{8,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\beyJ[\w-]{8,}\.[\w-]+|\bhv[sb]\.[\w-]{8,}|\bxox[a-z]-[A-Za-z0-9-]{8,}|\bsk-[\w-]{8,}|\bbearer[\s:=]+\S|(?:password|secret|token|api[_-]?key)["']?\s*[:=]/iu,
  "long-run": /[A-Za-z0-9+_=]{32,}/u,
  "long-token": /[A-Za-z0-9+/_=-]{32,}/u,
  "path-start": /(?<![\p{L}\p{Nd}])\/[^\s/]/u,
  "web-address": /:\/\/|https:[\\/]*github\.com[\\/]/iu,
  "owner-name": /jun[\s._-]*jose|junners/iu,
  "name-part": /(?<!\p{L})(?:jun|jose)(?!\p{L})/iu,
  "relative-path": /[\w.-]+\/[\w.-]+\/|[\w-]+\/[\w-]+\.[a-z]{1,5}\b/u,
};

const RULE_FIXES: Record<string, string> = {
  "at-sign": "Remove the at sign (@), which can name an e-mail address.",
  ipv4: "Remove the IPv4 network address.",
  ipv6: "Remove the IPv6 network address.",
  "home-path": "Remove the file path that starts at a home folder.",
  "drive-path": "Remove the file path that starts at a drive letter.",
  "local-name":
    "Remove the local host name, which ends in .internal, .local or .ts.net.",
  "token-fragment": "Remove the token prefix or the key header.",
  "token-shape":
    "Remove the token, the key, or the password or secret assignment.",
  "long-run": "Remove the run of 32 or more letters, digits and symbols.",
  "long-token": "Remove the run of 32 or more letters, digits and symbols.",
  "path-start": "Reword a word that starts with /.",
  "web-address":
    "Remove the web address, or use an allowed link of https://github.com/corekraft/kore/.",
  "owner-name": "Remove the owner name.",
  "name-part": "Remove the owner name.",
  "relative-path": "Remove the relative file path.",
};

export function fixOfRule(name: string): string {
  const fix = RULE_FIXES[name];
  if (fix === undefined) {
    throw new Error(
      `No fix is written for the rule ${name}. Add it to RULE_FIXES in tools/harness/src/cockpit/text-rules.ts.`,
    );
  }
  return fix;
}

export const LINK_SHAPE =
  /https:\/\/github\.com\/(?<repository>(?!\.{1,2}(?![\w.-]))[\w.-]+\/(?!\.{1,2}(?![\w.-]))[\w.-]+)\/(?:(?:issues|pull|actions\/runs)\/[0-9]+|commit\/[0-9a-f]{7,40}|blob\/main\/(?<path>(?!\.{1,2}(?![\w.-]))[\w.-]+(?:\/(?!\.{1,2}(?![\w.-]))[\w.-]+)*))(?:#issuecomment-[0-9]+)?(?![\w/\\#?%&=@+~-])(?!\.\w)/gu;

export const SLUG_SHAPE = /^(?![a-z0-9-]*[0-9a-f]{20})[a-z0-9-]{1,40}$/u;

const COMMIT = /^[0-9a-f]{40}$/u;

export function isCommitValue(text: string, field: string): boolean {
  return list.commitFields.includes(field) && COMMIT.test(text);
}

const RULES = (list.rules as Rule[]).map((rule) => ({
  ...rule,
  shape: RULE_SHAPES[rule.name]!,
}));

function readingsOf(text: string): string[] {
  let decoded = text;
  while (/%25/u.test(decoded)) {
    decoded = decoded.replaceAll("%25", "%");
  }
  decoded = decoded.replace(/%2f|%5c/giu, "/").replaceAll("\\", "/");
  decoded = decoded.replaceAll("%40", "@").replace(/%2e/giu, ".");
  decoded = decoded.replace(/[\p{Z}\uFEFF]/gu, " ");
  return decoded === text ? [text] : [text, decoded];
}

function withoutLinks(text: string) {
  const links: { link: string; path: string }[] = [];
  const outside = text.replace(LINK_SHAPE, (link, ...found: unknown[]) => {
    const { repository, path } = found.at(-1) as {
      repository: string;
      path?: string;
    };
    if (!list.allowedRepositories.includes(repository)) {
      return link;
    }
    links.push({ link, path: path ?? "" });
    return " ";
  });
  return { outside, links };
}

export function brokenRulesOf(text: string, record: RecordKind) {
  const { outside, links } = withoutLinks(text);
  const readings = readingsOf(outside);
  return RULES.filter(
    (rule) =>
      (rule.records === undefined || rule.records.includes(record)) &&
      (readings.some((reading) => rule.shape.test(reading)) ||
        (rule.inLinkPath === true &&
          links.some(({ path }) => rule.shape.test(path)))),
  ).map((rule) => rule.name);
}

export function groupOf(name: string): string {
  return RULES.find((rule) => rule.name === name)!.group;
}

export function isAllowedLink(url: string): boolean {
  return (
    withoutLinks(url).links[0]?.link === url &&
    brokenRulesOf(url, "snapshot").length === 0
  );
}

export function isSlug(value: string): boolean {
  return SLUG_SHAPE.test(value);
}
