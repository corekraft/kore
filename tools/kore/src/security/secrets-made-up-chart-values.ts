import { featureEnabled, type Environment } from "../config/index.js";

export const madeUpFlag = "secrets-api-made-up-values";

const knownEnvironments = [
  "local",
  "nonprod",
  "prod",
  "vps",
  "managed-example",
];
const madeUpEnvironments = ["local", "nonprod"];

export interface MadeUpChartValues {
  madeUpValues: "on" | "off";
  environment: string;
}

export function madeUpChartValues(
  environment: Pick<Environment, "name" | "features">,
): MadeUpChartValues {
  const name = environment.name;
  if (!knownEnvironments.includes(name)) {
    throw new Error(
      `No environment named \`${name}\`. Use one of ${knownEnvironments.join(", ")}, then render again.`,
    );
  }
  const on =
    featureEnabled(environment, madeUpFlag) &&
    madeUpEnvironments.includes(name);
  return { madeUpValues: on ? "on" : "off", environment: name };
}
