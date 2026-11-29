// The capability ladder's rung computation: the highest rung a capability's evidence reaches. The capability status command writes it, and measure's ladder counts it (ADR 0193, spec #2157).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

/** The rungs of the capability ladder, least to most proven. */
export const CAPABILITY_RUNGS = [
  "decided",
  "contract",
  "built",
  "proven",
  "live",
] as const;

export type CapabilityRung = (typeof CAPABILITY_RUNGS)[number];

/** Which rungs' evidence holds for one capability. */
export interface RungEvidence {
  decided: boolean;
  contract: boolean;
  built: boolean;
  proven: boolean;
  live: boolean;
}

/**
 * The status of a capability: the highest rung whose evidence holds, or null when
 * its decision is not evidenced, since nothing below `decided` is a capability.
 * A rung does not need the ones below it: a flag declared in code is `built`
 * whether or not its contract was recorded as a separate ticket.
 */
export function capabilityRung(evidence: RungEvidence): CapabilityRung | null {
  if (!evidence.decided) {
    return null;
  }
  const reached = CAPABILITY_RUNGS.filter(
    (rung) => rung !== "decided" && evidence[rung],
  );
  return reached.at(-1) ?? "decided";
}
