// The one list of agent roles and their guard groups (ADR 0078, ADR 0080). The hook guard reads these groups, and
// session close reads the non-writing roles. It lives in its own domain so neither imports the other.
export {
  CONSULTING_ROLES,
  DELIVERY_ROLES,
  GUARD_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
  ROLE_HARNESS,
  SPAWNED_ROLES,
} from "./guard-roles.js";
