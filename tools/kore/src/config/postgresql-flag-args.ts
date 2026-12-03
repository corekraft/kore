import { databaseRoleSplitArgs } from "./database-role-split-args.js";
import { serviceClassArgs } from "./service-class-args.js";
import type { Environment } from "./types.js";

export function postgresqlFlagArgs(
  environment: Environment,
  component: string,
): string[] {
  return [
    ...serviceClassArgs(environment, component),
    ...databaseRoleSplitArgs(environment, component),
  ];
}
