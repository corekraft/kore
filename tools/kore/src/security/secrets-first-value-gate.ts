export const firstValueFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
] as const;

export type FirstValueFact = (typeof firstValueFacts)[number];

export type FirstValueFacts = Partial<Record<FirstValueFact, boolean>>;

export interface FirstValueFactsPort {
  read(): Promise<FirstValueFacts>;
}

export const noFirstValueFacts: FirstValueFactsPort = {
  async read() {
    return {};
  },
};

const firstValueFactDescriptions: Record<FirstValueFact, string> = {
  restoreDrillPassed: "a restore drill of an OpenBao snapshot passed",
  snapshotJobRan: "the OpenBao snapshot job ran",
  offBoxCopiesConfirmed: "the owner confirmed the off-box copies",
};

export async function firstValueMissing(
  port: FirstValueFactsPort,
): Promise<FirstValueFact[]> {
  const facts = await port.read();
  return firstValueFacts.filter((fact) => facts[fact] !== true);
}

export function describeMissingFacts(
  missing: readonly FirstValueFact[],
): string {
  const named = missing
    .map((fact) => `\`${fact}\` (${firstValueFactDescriptions[fact]})`)
    .join(", ");
  return `The first application value of this environment waits for facts that the record does not show: ${named}. Record each missing fact, then send the value again.`;
}
