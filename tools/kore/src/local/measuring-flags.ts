export const MEASURES_LOCAL_FLAG = "flag-activate-measures-local";

export const LEDGER_PATH = ".kore/state/ledger.jsonl";

const LOCAL = "local";
const ACTIVATED = "flag.activated";
const MEASUREMENT = "measurement";

export interface PointerInput {
  root: string;
  environment: { name: string; features?: Record<string, boolean> };
  readText: (path: string) => Promise<string>;
}

export async function measuringPointer(
  input: PointerInput,
): Promise<string | undefined> {
  const { environment } = input;
  if (
    environment.name !== LOCAL ||
    environment.features?.[MEASURES_LOCAL_FLAG] !== true
  ) {
    return undefined;
  }
  const flags = await measuringFlags(input).catch(() => []);
  if (flags.length === 0) {
    return undefined;
  }
  return `Flags on in local under the measurement proof, with no verification outcome yet: ${flags.join(", ")}. Run \`harness flag progress --environment local\` to see each flag and its proof.`;
}

async function measuringFlags(input: PointerInput): Promise<string[]> {
  const { root, environment, readText } = input;
  const text = await readText(`${root}/${LEDGER_PATH}`);
  const names = new Set<string>();
  for (const line of text.split("\n")) {
    const flag = measuredFlag(parseLine(line));
    if (flag !== undefined && environment.features?.[flag] === true) {
      names.add(flag);
    }
  }
  return [...names].sort();
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

function measuredFlag(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { kind, label, proof } = value as Record<string, unknown>;
  const suffix = `@${LOCAL}`;
  if (
    kind !== ACTIVATED ||
    proof !== MEASUREMENT ||
    typeof label !== "string" ||
    !label.endsWith(suffix)
  ) {
    return undefined;
  }
  return label.slice(0, -suffix.length);
}
