import type { GraphEdge, GraphNode, WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

interface Products {
  readonly blocked: string;
  readonly blocker: string;
}

export function crossProductFindings(graph: WorkGraph): Finding[] {
  const found: Finding[] = [];
  for (const edge of graph.edges) {
    const blocked = graph.nodes.get(edge.blocked);
    const blocker = graph.nodes.get(edge.blocker);
    if (blocked === undefined || blocker === undefined) {
      continue;
    }
    const products = refusedProducts(edge, blocked, blocker);
    if (products !== undefined) {
      found.push(findingOf(edge, blocked, blocker, products));
    }
  }
  return found;
}

function refusedProducts(
  edge: GraphEdge,
  blocked: GraphNode,
  blocker: GraphNode,
): Products | undefined {
  const blockedProduct = blocked.product;
  const blockerProduct = blocker.product;
  if (
    blocked.state !== "open" ||
    blockedProduct === undefined ||
    blockerProduct === undefined ||
    blockedProduct === blockerProduct
  ) {
    return undefined;
  }
  const refused =
    edge.hotFile || (blocked.shape === "impl" && refusedBlocker(blocker));
  if (!refused) {
    return undefined;
  }
  return { blocked: blockedProduct, blocker: blockerProduct };
}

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
  if (node.ownerAction) {
    return "an owner action";
  }
  if (node.shape === "contract") {
    return "a contract";
  }
  if (node.shape === "decision") {
    return "a decision";
  }
  return "a ticket";
}

function findingOf(
  edge: GraphEdge,
  blocked: GraphNode,
  blocker: GraphNode,
  products: Products,
): Finding {
  const subject = `#${blocked.number} (product ${products.blocked}) is blocked by #${blocker.number} (product ${products.blocker}), ${describeBlocker(blocker)}`;
  if (edge.hotFile) {
    return {
      rule: "cross-product",
      severity: "error",
      issue: blocked.number,
      message: `${subject}, over an edge:hot-file link. That link exists only because the two tickets share a file, and it is legal only inside one product.`,
      fix: `Remove the edge:hot-file link from #${blocked.number} to #${blocker.number}: give the shared file to one product, or route the change through a shape:contract ticket that both products build against (ADR 0192).`,
    };
  }
  return {
    rule: "cross-product",
    severity: "error",
    issue: blocked.number,
    message: `${subject}, so the build crosses products.`,
    fix: `Route the dependency through a contract: block #${blocked.number} on a shape:contract ticket of product ${products.blocker} instead of #${blocker.number}, or remove the link if the build does not need it (cross-product build dependencies go through contracts, ADR 0192).`,
  };
}
