export const FACTORY_LABEL = "product-factory";
export const FACTORY_LIMIT = 0.3;

export interface Labelled {
  readonly number: number;
  readonly labels: readonly string[];
}

export interface FactoryShare {
  readonly inFlight: number;
  readonly factory: number;
  readonly share: number | null;
  readonly limit: number;
}

export function factoryShare(inFlight: readonly Labelled[]): FactoryShare {
  const factory = inFlight.filter((issue) =>
    issue.labels.includes(FACTORY_LABEL),
  ).length;
  return {
    inFlight: inFlight.length,
    factory,
    share: inFlight.length === 0 ? null : factory / inFlight.length,
    limit: FACTORY_LIMIT,
  };
}
