const WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
  "ParenthesizedExpression",
]);

export function unwrap(node) {
  let inner = node;
  while (inner && WRAPPERS.has(inner.type)) {
    inner = inner.expression;
  }
  return inner;
}

export function walk(node, visit) {
  if (Array.isArray(node)) {
    for (const item of node) {
      walk(item, visit);
    }
    return;
  }
  if (!node || typeof node.type !== "string") {
    return;
  }
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key !== "parent" && value !== null && typeof value === "object") {
      walk(value, visit);
    }
  }
}

export const nameOf = (node) => node?.name ?? node?.value;

export function stringOf(node) {
  const inner = node?.type === "ImportExpression" ? node.source : node;
  return typeof inner?.value === "string" ? inner.value : undefined;
}

export function viCall(node, ...methods) {
  const callee = node.type === "CallExpression" ? node.callee : undefined;
  return (
    callee?.type === "MemberExpression" &&
    callee.object.name === "vi" &&
    methods.includes(callee.property.name)
  );
}

function importedName(specifier) {
  if (specifier.type === "ImportSpecifier") {
    return nameOf(specifier.imported);
  }
  return specifier.type === "ImportDefaultSpecifier" ? "default" : "*";
}

export function valueImports(program) {
  const found = [];
  for (const node of program.body) {
    if (node.type !== "ImportDeclaration" || node.importKind === "type") {
      continue;
    }
    const values = node.specifiers.filter((s) => s.importKind !== "type");
    if (node.specifiers.length > 0 && values.length === 0) {
      continue;
    }
    found.push({
      node,
      specifier: node.source.value,
      names: values.map(importedName),
    });
  }
  return found;
}
