import { createHash } from "node:crypto";

export interface DrillValueHashPort {
  read(environment: string): Promise<string | undefined>;
}

export const noDrillValueHash: DrillValueHashPort = {
  async read() {
    return undefined;
  },
};

export type DrillValueHashCheck = "matches" | "mismatch" | "missing";

export function drillValueSha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function expectedHashOrUndefined(
  port: DrillValueHashPort,
  environment: string,
): Promise<string | undefined> {
  try {
    const expected = await port.read(environment);
    return typeof expected === "string" && expected !== ""
      ? expected
      : undefined;
  } catch {
    return undefined;
  }
}

export async function checkDrillValueHash(
  port: DrillValueHashPort,
  environment: string,
  value: string,
): Promise<DrillValueHashCheck> {
  const expected = await expectedHashOrUndefined(port, environment);
  if (expected === undefined) {
    return "missing";
  }
  return expected === drillValueSha256(value) ? "matches" : "mismatch";
}

const missingWording =
  "The first application value of this environment waits for the SHA-256 check of the drill value, which the API reads from its own store. The store gives no expected hash, so this API accepts no value until the store gives one. The store port is still to be built in [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369).";

const mismatchWording =
  "The value does not match the SHA-256 of the drill value that the API's store holds for this environment, so this API refuses it. Send the drill value that the restore drill recorded.";

export function describeDrillValueRefusal(
  check: Exclude<DrillValueHashCheck, "matches">,
): string {
  return check === "missing" ? missingWording : mismatchWording;
}
