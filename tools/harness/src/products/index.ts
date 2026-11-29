// The products domain: the product table in docs/domains/context-map.md, the planner
// that gives each open item its product label, the gh calls that apply it (ADR 0193,
// #2283), and the audit that checks every open issue carries exactly one, with the
// exempt list of containers it does not report (#2284). The CLI reaches it only through
// this surface.
export { ProductsError } from "./error.js";
export { auditProductLabels, type AuditReport } from "./check.js";
export {
  EXEMPT_KINDS,
  parseExemptTable,
  type ExemptKind,
  type ExemptRow,
} from "./exempt.js";
export {
  applyLabelPlan,
  LIST_LIMIT,
  readOpenIssues,
  readProductState,
} from "./labels.js";
export {
  PRODUCT_LABEL_COLOR,
  planProductLabels,
  productLabel,
  type IssueLabelWrite,
  type LabelCreate,
  type LabelPlan,
  type LabelPlanInput,
  type LabelSkip,
  type OpenIssue,
} from "./plan.js";
export {
  PRODUCT_KINDS,
  parseProductTable,
  type ProductKind,
  type ProductRow,
} from "./table.js";
