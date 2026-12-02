export const OPERATORS_GROUP = "group:default/platform-operators";

export function decide(ownershipEntityRefs) {
  return ownershipEntityRefs?.includes(OPERATORS_GROUP) ? "ALLOW" : "DENY";
}
