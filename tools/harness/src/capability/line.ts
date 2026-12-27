export const CAPABILITY_LINE_FORMAT =
  /^Capability: ([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)$/;

export const FORMAT_REFUSAL =
  "The Capability line must read: Capability: <domain>/<slug>. Both parts use lower case letters, digits and hyphens.";

const CAPABILITY_LINE_PREFIX = "Capability:";

export type CapabilityLineResult =
  | { ok: true; value: { domain: string; slug: string } }
  | { ok: false; error: string };

export function checkCapabilityLine(
  text: string,
  known: ReadonlyMap<string, ReadonlySet<string>>,
): CapabilityLineResult {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith(CAPABILITY_LINE_PREFIX));
  const [line, ...others] = lines;
  if (line === undefined) {
    return {
      ok: false,
      error:
        "No Capability line. Add one line: Capability: <domain>/<slug>. Example: Capability: factory/capability-line.",
    };
  }
  if (others.length > 0) {
    return {
      ok: false,
      error: `Found ${lines.length} Capability lines. Keep exactly one.`,
    };
  }
  const match = CAPABILITY_LINE_FORMAT.exec(line);
  const domain = match?.[1];
  const slug = match?.[2];
  if (domain === undefined || slug === undefined) {
    return { ok: false, error: FORMAT_REFUSAL };
  }
  const capabilities = known.get(domain);
  if (capabilities === undefined) {
    const domains = [...known.keys()].sort().join(", ");
    return {
      ok: false,
      error: `Unknown domain ${domain}. The domains are: ${domains}.`,
    };
  }
  if (!capabilities.has(slug)) {
    const list = [...capabilities].sort().join(", ");
    return {
      ok: false,
      error: `Unknown capability ${domain}/${slug}. The capabilities of ${domain} are: ${list}. Use one of them, or add the entry to docs/domains/${domain}/CAPABILITIES.md at state decided.`,
    };
  }
  return { ok: true, value: { domain, slug } };
}
