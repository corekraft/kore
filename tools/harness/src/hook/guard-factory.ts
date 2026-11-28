// Whether the guard binds a flagged role (idea 0090). The live advisor runs unbounded today; once
// factory-roles is on in the local overlay, spawn starts the factory advisor and the guard binds it
// as a read-only role. Only a call from a flagged role reads the overlay, so every other call pays nothing.
import type { FileSystem } from "../runtime/index.js";
import { FACTORY_ROLES_FLAG } from "../session/index.js";
import { FLAGGED_ROLES } from "./guard-roles.js";
import { localFlagOn } from "./guard-local-flag.js";

/** Whether factory-roles is on for this call's role: read only for a flagged role, off for every other. */
export async function factoryRolesFor(
  fs: FileSystem,
  root: string,
  role: unknown,
): Promise<boolean> {
  return (
    typeof role === "string" &&
    FLAGGED_ROLES.includes(role) &&
    (await localFlagOn(fs, root, FACTORY_ROLES_FLAG))
  );
}
