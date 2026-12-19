export type MemberKind = "service" | "agent" | "person";

export type Intake = "rendered" | "pushed";

export interface ProductDeclaration {
  product: string;
  intake: Intake;
  kinds: readonly MemberKind[];
}

export function acceptsKind(
  declaration: ProductDeclaration,
  kind: MemberKind,
): boolean {
  return declaration.kinds.includes(kind);
}
