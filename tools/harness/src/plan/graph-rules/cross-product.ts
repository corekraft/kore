import type { GraphEdge, GraphNode, WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/** The products on the two ends of a refused link: the blocked ticket's, then the blocker's. */
interface Products {
  readonly blocked: string;
  readonly blocker: string;
}

/**
 * An implementation builds on its own product, or on another product's contract (ADR 0192). A
 * blocked-by link from an open implementation to another product's implementation, live proof or
 * owner action fails, and so does an edge:hot-file link across products, which is legal only inside
 * one product. Items without a product label are skipped until the labelling pass (Step 4).
 */
export function crossProductFindings(graph: WorkGraph): Finding[] {
  const found: Finding[] = [];
  for (const edge of graph.edges) {
    const blocked = graph.nodes.get(edge.blocked);
    const blocker = graph.nodes.get(edge.blocker);
    if (blocked === undefined || blocker === undefined) {
      continue;
    }
    const products = refusedProducts(blocked, blocker);
    if (products !== undefined) {
      found.push(findingOf(edge, blocked, blocker, products));
    }
  }
  return found;
}

/** The two products of a refused link, or undefined when the link is legal or a product is unlabelled. */
function refusedProducts(
  blocked: GraphNode,
  blocker: GraphNode,
): Products | undefined {
  const blockedProduct = blocked.product;
  const blockerProduct = blocker.product;
  if (
    blocked.state !== "open" ||
    blocked.shape !== "impl" ||
    blockedProduct === undefined ||
    blockerProduct === undefined ||
    blockedProduct === blockerProduct ||
    !refusedBlocker(blocker)
  ) {
    return undefined;
  }
  return { blocked: blockedProduct, blocker: blockerProduct };
}

/**
 * What an implementation may not build on from another product: an implementation, a live proof or
 * an owner action. A contract is the way across, and an owner-action decision is filed as a decision
 * (ADR 0191), so neither is refused.
 */
function refusedBlocker(node: GraphNode): boolean {
  return (
    node.shape === "impl" ||
    node.shape === "live-proof" ||
    (node.ownerAction && node.shape !== "decision")
  );
}

function describeBlocker(node: GraphNode): string {
  if (node.shape === "impl") {
    return "an implementation";
  }
  if (node.shape === "live-proof") {
    return "a live proof";
  }
  return "an owner action";
}

function findingOf(
  edge: GraphEdge,
  blocked: GraphNode,
  blocker: GraphNode,
  products: Products,
): Finding {
  const hotFile = edge.hotFile
    ? " The link is edge:hot-file, which is legal only between two implementations of one product."
    : "";
  return {
    rule: "cross-product",
    severity: "error",
    issue: blocked.number,
    message: `#${blocked.number} (product ${products.blocked}) is blocked by #${blocker.number} (product ${products.blocker}), ${describeBlocker(blocker)}, so the build crosses products.${hotFile}`,
    fix: `Route the dependency through a contract: block #${blocked.number} on a shape:contract ticket of product ${products.blocker} instead of #${blocker.number}, or remove the link if the build does not need it (cross-product build dependencies go through contracts, ADR 0192).`,
  };
}
