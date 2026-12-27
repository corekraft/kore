import { createRequire } from "node:module";

const YAML = createRequire(
  new URL("../tools/kore/package.json", import.meta.url),
)("yaml");
const recordOptions = { schema: "core", uniqueKeys: true, maxAliasCount: 0 };

const words = new Set([
  "y",
  "Y",
  "yes",
  "Yes",
  "YES",
  "n",
  "N",
  "no",
  "No",
  "NO",
  "on",
  "On",
  "ON",
  "off",
  "Off",
  "OFF",
  "null",
  "Null",
  "NULL",
  "~",
]);

export function findUnquotedWords(text) {
  const lineCounter = new YAML.LineCounter();
  const document = YAML.parseDocument(text, { ...recordOptions, lineCounter });
  if (document.errors.length > 0) throw new Error(document.errors[0].message);
  const found = [];
  YAML.visit(document, {
    Scalar(key, node) {
      if (node.type !== YAML.Scalar.PLAIN) return;
      const word = text.slice(node.range[0], node.range[1]);
      if (!words.has(word)) return;
      const { line, col } = lineCounter.linePos(node.range[0]);
      found.push({
        line,
        column: col,
        word,
        kind: key === "key" ? "key" : "value",
      });
    },
  });
  return found;
}
