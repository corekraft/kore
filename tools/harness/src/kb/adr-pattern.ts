// The tracked-file pattern for an ADR: a Markdown file in docs/decisions or in a domain's decisions folder. kb classifies tracked files with it; to find one ADR by number, kb asks the adr lookup (ADR 0193 Refinements). Constants only, so the kb checks that import it form no cycle with the adr barrel.
// ADR: 0193

/** An ADR's repository-relative path in either decision folder: `docs/decisions` or `docs/domains/<slug>/decisions`. Only a numbered file is an ADR, so the generated `docs/decisions/moved.md` is not one (#2315). */
export const ADR =
  /^docs\/(?:decisions|domains\/[^/]+\/decisions)\/\d{4}-[^/]+\.md$/;

/** A root ADR: a numbered file directly in docs/decisions. Only these carry `scope: platform`; a domain's ADR is scoped by its folder (#2317). */
export const ROOT_ADR = /^docs\/decisions\/\d{4}-[^/]+\.md$/;
