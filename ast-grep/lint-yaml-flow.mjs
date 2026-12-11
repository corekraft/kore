import * as prettier from "../tools/harness/node_modules/prettier/index.mjs";

const brackets = { flowMapping: "{}", flowSequence: "[]" };

function outermostFlow(node, ancestors = []) {
  if (Object.hasOwn(brackets, node.type)) return [{ node, ancestors }];
  return (node.children ?? [])
    .filter(Boolean)
    .flatMap((child) => outermostFlow(child, [node, ...ancestors]));
}

async function parse(text, options) {
  const { ast } = await prettier.__debug.parse(text, options);
  return outermostFlow(ast);
}

async function findMultiline(text, options) {
  const flows = await parse(text, options);
  const formatted = await parse(await prettier.format(text, options), options);
  if (flows.length !== formatted.length)
    throw new Error(
      "prettier changed the number of {} and [] collections, so they cannot be matched to their source lines; write this file's multi-line collections in block style by hand",
    );
  return flows.filter(({ node, ancestors }, index) => {
    const { start, end } = formatted[index].node.position;
    const isRoot = ancestors[0].type === "documentBody";
    const isTemplate = text.startsWith("{{", node.position.start.offset);
    return !isRoot && !isTemplate && start.line !== end.line;
  });
}

export async function multilineFlow(text, config = {}) {
  const found = await findMultiline(text, { ...config, parser: "yaml" });
  return found.map(({ node }) => {
    const { line, column } = node.position.start;
    return { line, column, kind: brackets[node.type] };
  });
}

function sliceContent(text, holder) {
  const content = holder?.children?.[0];
  if (!content) return "";
  const start = Math.min(
    ...[content, content.tag, content.anchor]
      .filter(Boolean)
      .map(({ position }) => position.start.offset),
  );
  return text.slice(start, content.position.end.offset);
}

function blockEntry(text, flow, item) {
  const dash = flow.type === "flowSequence" ? "- " : "";
  if (item.type !== "flowMappingItem") return dash + sliceContent(text, item);
  const [key, value] = item.children;
  return `${dash}${sliceContent(text, key)}: ${sliceContent(text, value)}`.trimEnd();
}

function blockPlacement({ node, ancestors: [parent, item] }) {
  if (node.tag || node.anchor || node.children.length === 0) return undefined;
  if (parent.type === "sequenceItem")
    return { indent: node.position.start.column - 1, lead: " " };
  if (parent.type !== "mappingValue" || item.type !== "mappingItem")
    return undefined;
  const indent = item.position.start.column + 1;
  return { indent, lead: `\n${" ".repeat(indent)}` };
}

function contentOnly(text) {
  return text.replace(/[\s,:?-]/gu, "");
}

function toBlock(text, flow) {
  const { start, end } = flow.node.position;
  const placement = blockPlacement(flow);
  const before = text.slice(0, start.offset).trimEnd();
  const startsAfterMarker = /[:-]$/u.test(before);
  if (!placement || !startsAfterMarker) return text;
  const margin = " ".repeat(placement.indent);
  const entries = flow.node.children.map((item) =>
    blockEntry(text, flow.node, item),
  );
  const inner = text.slice(start.offset + 1, end.offset - 1);
  const losesContent = contentOnly(inner) !== contentOnly(entries.join(""));
  if (losesContent) return text;
  const block = entries
    .map((entry) => entry.replace(/\n[ \t]*(?=\S)/gu, `\n${margin}    `))
    .join(`\n${margin}`);
  return before + placement.lead + block + text.slice(end.offset);
}

export async function fixMultilineFlow(text, config = {}) {
  const options = { ...config, parser: "yaml" };
  const wasFormatted = (await prettier.format(text, options)) === text;
  let current = text;
  for (;;) {
    const found = await findMultiline(current, options);
    const next = found.reduceRight(
      (result, flow) => toBlock(result, flow),
      current,
    );
    if (next === current) break;
    current = next;
  }
  return wasFormatted ? prettier.format(current, options) : current;
}
