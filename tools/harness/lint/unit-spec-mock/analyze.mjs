import { basename, dirname, join } from "node:path";
import {
  nameOf,
  stringOf,
  unwrap,
  valueImports,
  viCall,
  walk,
} from "./ast.mjs";

const UNIT_SPEC =
  /^tools\/(?:harness\/(?:src|tests)|kore\/src)\/(?!.*\.live\.spec\.ts$).*\.spec\.ts$/;
const PROCESS = new Set(["child_process", "execa"]);
const FILES = new Set(["fs", "fs/promises"]);

const bare = (specifier) => specifier.replace(/^node:/, "");

export function repoPath(filename) {
  return /\/(tools\/(?:kore|harness)\/.*)$/.exec(filename)?.[1];
}

export const isUnitSpec = (filename) =>
  UNIT_SPEC.test(repoPath(filename) ?? "");

function overrides(factory) {
  const names = new Set();
  walk(factory, (node) => {
    if (node.type !== "Property") {
      return;
    }
    const name = nameOf(node.key);
    const value = unwrap(node.value);
    const passThrough =
      value.type === "MemberExpression" && nameOf(value.property) === name;
    if (!passThrough) {
      names.add(name);
    }
  });
  return names;
}

function isPartial(factory) {
  if (!factory?.params) {
    return false;
  }
  let partial = factory.params.length > 0;
  walk(factory.body, (node) => {
    partial ||= viCall(node, "importActual");
  });
  return partial;
}

function readCalls(modules, filename, program) {
  const mocked = new Map();
  const unresolved = [];
  const actuals = [];
  const dynamic = [];
  walk(program, (node) => {
    if (viCall(node, "mock", "doMock")) {
      const [first, factory] = node.arguments;
      const specifier = stringOf(first);
      if (specifier === undefined) {
        return;
      }
      const target = modules.resolve(filename, specifier);
      if (specifier.startsWith(".") && !target) {
        unresolved.push({ node, specifier });
        return;
      }
      mocked.set(target ?? bare(specifier), {
        partial: isPartial(factory) ? overrides(factory) : undefined,
      });
    } else if (viCall(node, "importActual")) {
      actuals.push({ node, specifier: stringOf(node.arguments[0]) ?? "" });
    } else if (node.type === "AwaitExpression") {
      const specifier = stringOf(
        node.argument.type === "ImportExpression" ? node.argument : undefined,
      );
      if (specifier?.startsWith(".")) {
        dynamic.push({ node, specifier, names: ["*"] });
      }
    }
  });
  return { mocked, unresolved, actuals, dynamic };
}

const words = (path) => basename(path, ".ts").split(/[-.]/);

function pickUnit(modules, filename, imports, mocked) {
  const stem = words(filename.replace(/\.spec\.ts$/, ".ts"));
  const candidates = imports.filter(({ target }) => {
    const mock = target && mocked.get(target);
    return (
      target &&
      (!mock || (mock.partial && words(target).join() === stem.join()))
    );
  });
  const prefixes = stem.map((_, i) => stem.slice(0, stem.length - i));
  for (const prefix of prefixes) {
    const named = candidates.find(
      ({ target }) =>
        words(target).join() === prefix.join() && !modules.isFixture(target),
    );
    if (named) {
      return named.target;
    }
  }
  const beside = (parts) => join(dirname(filename), `${parts.join("-")}.ts`);
  const own = join(dirname(filename), `${basename(filename, ".spec.ts")}.ts`);
  if (modules.isFile(own)) {
    return own;
  }
  const local = candidates.find(
    ({ specifier, target }) =>
      specifier.startsWith("./") &&
      !target.endsWith("index.ts") &&
      !modules.isFixture(target),
  );
  if (local) {
    return local.target;
  }
  const sibling = prefixes
    .map(beside)
    .find((path) => modules.isFile(path) && !mocked.has(path));
  return sibling ?? candidates[0]?.target;
}

function builtin(specifier, via) {
  const name = bare(specifier);
  if (PROCESS.has(name)) {
    return {
      key: `real-process ${via} ${specifier}`,
      detail: `the ${via} starts a real process; add vi.mock("${specifier}") to the spec`,
    };
  }
  return FILES.has(name) && via === "unit"
    ? {
        key: `real-fs ${specifier}`,
        detail: `the unit reads real files; add vi.mock("${specifier}") to the spec`,
      }
    : undefined;
}

function dependency(modules, use, mocked, unit) {
  const { target, specifier, names, via } = use;
  if (!specifier.startsWith(".")) {
    return mocked.has(bare(specifier)) ? undefined : builtin(specifier, via);
  }
  if (!target || target === unit || modules.isFixture(target)) {
    return undefined;
  }
  const live = names.filter((name) => modules.exportBehaves(target, name));
  const mock = mocked.get(target);
  if (live.length === 0 || (mock && !mock.partial)) {
    return undefined;
  }
  const real = mock ? live.filter((name) => !mock.partial.has(name)) : live;
  if (real.length === 0) {
    return undefined;
  }
  const path = repoPath(target) ?? specifier;
  const list = real.join(", ");
  return mock
    ? {
        key: `partial-mock ${path}`,
        detail: `the mock keeps ${list} real; override each one the ${via} uses`,
      }
    : {
        key: `unmocked ${path}`,
        detail: `the ${via} imports ${list} with behaviour; add a vi.mock for "${specifier}" as the spec would import it`,
      };
}

export function analyze(modules, filename, program) {
  const calls = readCalls(modules, filename, program);
  const { mocked } = calls;
  const imports = [
    ...valueImports(program),
    ...calls.dynamic.filter(
      (d) => !mocked.has(modules.resolve(filename, d.specifier)),
    ),
  ].map((i) => ({ ...i, target: modules.resolve(filename, i.specifier) }));
  const unit = pickUnit(modules, filename, imports, mocked);
  const uses = imports.map((i) => ({ ...i, via: "spec" }));
  if (unit) {
    const own = imports.find((i) => i.target === unit)?.node;
    for (const i of valueImports(modules.parse(unit))) {
      const target = modules.resolve(unit, i.specifier);
      uses.push({ ...i, target, via: "unit", node: own ?? program });
    }
  }
  const found = new Map();
  const add = (node, violation) => {
    if (violation && !found.has(violation.key)) {
      found.set(violation.key, { ...violation, node });
    }
  };
  for (const { node, specifier } of calls.unresolved) {
    add(node, {
      key: `unresolved-mock ${specifier}`,
      detail: "no file is at this path, so nothing is mocked; fix the path",
    });
  }
  for (const { node, specifier } of calls.actuals) {
    const target = modules.resolve(filename, specifier);
    if (target && !mocked.get(target)?.partial) {
      add(node, {
        key: `import-actual ${repoPath(target) ?? specifier}`,
        detail: "vi.importActual runs the real module; use a mock instead",
      });
    }
  }
  for (const use of uses) {
    add(use.node, dependency(modules, use, mocked, unit));
  }
  return [...found.values()];
}
