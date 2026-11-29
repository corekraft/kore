// ADR: 0137

/**
 * The charts whose closed schemas name no feature flag and whose templates
 * read none (the delivery charts, the portal and the PostgreSQL API): kore passes
 * them no `features.*` value on either path, since Helm refuses a key the schema
 * does not declare.
 */
export const featureFreeCharts: ReadonlySet<string> = new Set([
  "kore-config-delivery",
  "kore-golden-path-delivery",
  "kore-platform-backstage",
  "kore-postgresql-api",
]);
