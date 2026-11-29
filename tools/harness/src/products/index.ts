// The products domain: the product table in docs/domains/context-map.md, the planner
// that gives each open item its product label, and the gh calls that apply it
// (ADR 0193, #2283). The CLI reaches it only through this surface.
export { ProductsError } from "./error.js";
export { applyLabelPlan, LIST_LIMIT, readProductState } from "./labels.js";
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
