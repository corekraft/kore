import { databaseBackupsArgs } from "./database-backups-args.js";
import { databaseRoleSplitArgs } from "./database-role-split-args.js";
import { dynamicDdlCredentialArgs } from "./dynamic-ddl-credential-args.js";
import { platformMirrorArgs } from "./platform-mirror-args.js";
import { serviceClassArgs } from "./service-class-args.js";
import type { Environment } from "./types.js";

export function postgresqlFlagArgs(
  environment: Environment,
  component: string,
): string[] {
  return [
    ...serviceClassArgs(environment, component),
    ...databaseRoleSplitArgs(environment, component),
    ...databaseBackupsArgs(environment, component),
    ...dynamicDdlCredentialArgs(environment, component),
    ...platformMirrorArgs(environment, component),
  ];
}
