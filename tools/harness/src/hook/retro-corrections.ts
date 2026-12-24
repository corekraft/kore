import { createHash } from "node:crypto";

export interface Evidence {
  session: string;
  line: number;
}

export interface Correction {
  id: string;
  sessions: number;
  evidence: Evidence[];
}

const idOf = (basis: string): string =>
  createHash("sha1").update(basis).digest("hex").slice(0, 8);

export function correctionsOf(
  phraseSessions: ReadonlyMap<string, Evidence[]>,
  withheld: ReadonlySet<string>,
): Correction[] {
  const byEvidence = new Map<
    string,
    { phrases: string[]; evidence: Evidence[] }
  >();
  for (const [phrase, evidence] of phraseSessions) {
    if (evidence.length < 2) {
      continue;
    }
    const key = JSON.stringify(evidence);
    const group = byEvidence.get(key) ?? { phrases: [], evidence };
    group.phrases.push(phrase);
    byEvidence.set(key, group);
  }
  return [...byEvidence.values()]
    .map(({ phrases, evidence }) => {
      const hidden = evidence.some(({ session }) => withheld.has(session));
      const basis = hidden
        ? JSON.stringify(evidence)
        : phrases.sort().join("\n");
      return { id: idOf(basis), sessions: evidence.length, evidence };
    })
    .sort((a, b) => b.sessions - a.sessions);
}
