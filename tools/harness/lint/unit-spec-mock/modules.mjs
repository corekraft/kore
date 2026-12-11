import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve as resolvePath } from "node:path";
import { parseAst } from "rolldown/parseAst";
import { nameOf, unwrap, valueImports } from "./ast.mjs";

const DATA_CLASSES = new Set([
  "Set",
  "Map",
  "WeakMap",
  "WeakSet",
  "RegExp",
  "URL",
]);
const FIXTURE = /(\.fixtures|-fixtures)\.ts$|\/src\/testing\//;
const TEST_FILE = /(\.spec|-support|\.live|\.fixtures|-fixtures)\.ts$/;
const SOURCE_EXTENSION = /\.(ts|tsx|mts|mjs|js)$/;

const parsed = new Map();
const importers = new Map();

function parse(path) {
  if (!parsed.has(path)) {
    const lang = /\.(m?js|cjs)$/.test(path) ? "js" : "ts";
    parsed.set(path, parseAst(readFileSync(path, "utf8"), { lang }, path));
  }
  return parsed.get(path);
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();

function resolve(from, specifier) {
  if (!specifier.startsWith(".")) {
    return undefined;
  }
  const path = resolvePath(dirname(from), specifier);
  return [
    path.replace(/\.js$/, ".ts"),
    path,
    `${path}.ts`,
    join(path, "index.ts"),
    path.replace(/\.js$/, ".tsx"),
    path.replace(/\.mjs$/, ".d.mts"),
  ].find(isFile);
}

function bindings(path) {
  const local = new Map();
  const exported = new Map();
  const stars = [];
  const declare = (node, isExported) => {
    const declared =
      node.type === "VariableDeclaration" ? node.declarations : [node];
    for (const item of declared) {
      const name = item.id?.name;
      if (name !== undefined) {
        local.set(name, { node: item });
        if (isExported) {
          exported.set(name, { node: item });
        }
      }
    }
  };
  for (const node of parse(path).body) {
    if (node.type === "ImportDeclaration" && node.importKind !== "type") {
      for (const s of node.specifiers.filter((x) => x.importKind !== "type")) {
        const name = s.imported ? nameOf(s.imported) : "*";
        local.set(s.local.name, { from: node.source.value, name });
      }
    } else if (node.type === "ExportAllDeclaration") {
      if (node.exportKind !== "type") {
        stars.push(node.source.value);
      }
    } else if (node.type === "ExportDefaultDeclaration") {
      exported.set("default", { node: node.declaration });
    } else if (node.type === "ExportNamedDeclaration") {
      if (node.declaration) {
        declare(node.declaration, true);
      }
      for (const s of node.specifiers) {
        if (node.exportKind === "type" || s.exportKind === "type") {
          continue;
        }
        const name = nameOf(s.local);
        exported.set(
          nameOf(s.exported),
          node.source ? { from: node.source.value, name } : { local: name },
        );
      }
    } else {
      declare(node, false);
    }
  }
  return { local, exported, stars };
}

function classBehaves(node) {
  const parent = node.superClass?.name ?? node.superClass?.property?.name;
  return !parent?.endsWith("Error");
}

function valueBehaves(path, value, seen) {
  const node = unwrap(value);
  if (!node) {
    return false;
  }
  const any = (items) => items.some((i) => valueBehaves(path, i, seen));
  switch (node.type) {
    case "ArrowFunctionExpression":
    case "FunctionExpression":
    case "FunctionDeclaration":
    case "TSDeclareFunction":
      return true;
    case "ClassExpression":
    case "ClassDeclaration":
      return classBehaves(node);
    case "VariableDeclarator":
      return valueBehaves(path, node.init, seen);
    case "ObjectExpression":
      return any(node.properties.map((p) => p.value ?? p.argument));
    case "ArrayExpression":
      return any(node.elements);
    case "SpreadElement":
      return valueBehaves(path, node.argument, seen);
    case "NewExpression":
      return !DATA_CLASSES.has(node.callee.name);
    case "CallExpression":
      return node.callee.object?.name === "Object"
        ? any(node.arguments)
        : /^[a-z]/.test(node.callee.name ?? "");
    case "Identifier":
      return localBehaves(path, node.name, seen);
    default:
      return false;
  }
}

function bindingBehaves(path, binding, seen) {
  if (binding.node) {
    return valueBehaves(path, binding.node, seen);
  }
  if (binding.local !== undefined) {
    return localBehaves(path, binding.local, seen);
  }
  const target = resolve(path, binding.from);
  return target !== undefined && exportBehaves(target, binding.name, seen);
}

function localBehaves(path, name, seen) {
  const key = `local ${path} ${name}`;
  const binding = bindings(path).local.get(name);
  if (seen.has(key) || !binding) {
    return false;
  }
  seen.add(key);
  return bindingBehaves(path, binding, seen);
}

const isConstantName = (name) =>
  /^[A-Z0-9_]+$/.test(name) || name.endsWith("Error") || /^fake/i.test(name);

function exportBehaves(path, name, seen = new Set()) {
  const key = `export ${path} ${name}`;
  if (isConstantName(name) || !SOURCE_EXTENSION.test(path) || seen.has(key)) {
    return false;
  }
  seen.add(key);
  const { exported, stars } = bindings(path);
  if (name === "*") {
    const names = [...exported.keys()];
    return (
      names.some((n) => exportBehaves(path, n, seen)) ||
      stars.some((from) => bindingBehaves(path, { from, name }, seen))
    );
  }
  const binding = exported.get(name);
  return binding
    ? bindingBehaves(path, binding, seen)
    : stars.some((from) => bindingBehaves(path, { from, name }, seen));
}

function sourcesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : sourcesUnder(path);
    }
    return entry.name.endsWith(".ts") && !TEST_FILE.test(entry.name)
      ? [path]
      : [];
  });
}

function productionImports(src, target) {
  if (!importers.has(src)) {
    importers.set(
      src,
      sourcesUnder(src).map((path) => [path, readFileSync(path, "utf8")]),
    );
  }
  const stem = `/${basename(target, ".ts")}.js`;
  return importers
    .get(src)
    .some(
      ([path, text]) =>
        text.includes(stem) &&
        valueImports(parse(path)).some(
          (i) => resolve(path, i.specifier) === target,
        ),
    );
}

function isFixture(path) {
  if (FIXTURE.test(path)) {
    return true;
  }
  const root = /^.*\/tools\/(?:kore|harness)(?=\/)/.exec(path)?.[0];
  return (
    path.endsWith("-support.ts") &&
    root !== undefined &&
    !productionImports(`${root}/src`, path)
  );
}

export const modules = { parse, resolve, exportBehaves, isFixture, isFile };
