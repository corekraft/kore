export const serviceSloFieldFlag = "service-slo-field";

export interface ServiceSlo {
  objective: number;
  errorQuery: string;
  totalQuery: string;
}

export interface ServiceSloInput {
  file: string;
  manifest: unknown;
  sloFieldOn: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function serviceSloErrors(input: ServiceSloInput): string[] {
  const { file, manifest, sloFieldOn } = input;
  if (!sloFieldOn) {
    return [];
  }
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const slo = isRecord(spec) ? spec.slo : undefined;
  if (!isRecord(slo) || typeof slo.objective !== "number") {
    return [];
  }
  if (slo.objective > 0 && slo.objective < 100) {
    return [];
  }
  return [
    `${file}: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got ${slo.objective}`,
  ];
}
