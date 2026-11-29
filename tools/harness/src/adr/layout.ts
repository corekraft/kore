// Where ADRs live and the error every ADR command refuses with: constants and an error class only, so the lookup and the commands import them without a cycle.
// ADR: 0193

/** The platform-wide decisions folder, relative to the repository root. New ADRs are written here until a domain's charter has merged. */
export const DECISIONS = "docs/decisions";

/** The folder that holds one folder of ADRs per domain, relative to the repository root. */
export const DOMAINS = "docs/domains";

/** An expected, user-correctable problem; the message names the fix. */
export class AdrError extends Error {}
