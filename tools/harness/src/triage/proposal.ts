import { SHAPES } from "../plan/index.js";

const REASON_LIMIT = 300;

export interface Proposal {
  readonly shape: string;
  readonly product: string;
  readonly reason: string;
}

export interface Refused {
  readonly refusal: string;
}

function objectIn(summary: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(summary);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function oneLine(reason: string): string {
  return reason
    .replace(/\s+/g, " ")
    .replace(/`/g, "'")
    .replace(/<!--/g, "< !--")
    .trim()
    .slice(0, REASON_LIMIT);
}

export function parseProposal(
  summary: string,
  labels: readonly string[],
): Proposal | Refused {
  const found = objectIn(summary);
  if (found === undefined) {
    return { refusal: "its report is not one JSON object" };
  }
  const { shape, product, reason } = found;
  if (typeof shape !== "string") {
    return { refusal: "it must name exactly one shape label" };
  }
  if (typeof product !== "string") {
    return { refusal: "it must name exactly one product label" };
  }
  if (
    !labels.includes(shape) ||
    !SHAPES.some((known) => shape === `shape:${known}`)
  ) {
    return { refusal: "it names a shape label that does not exist" };
  }
  if (!labels.includes(product) || !product.startsWith("product-")) {
    return { refusal: "it names a product label that does not exist" };
  }
  const why = typeof reason === "string" ? oneLine(reason) : "";
  return why === ""
    ? { refusal: "it gives no reason" }
    : { shape, product, reason: why };
}
