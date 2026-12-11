import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const PACKAGES = {
  kore: {
    dir: "tools/kore",
    full: [
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      "vitest.config.ts",
      "src/test-setup-support.ts",
    ],
    readsRepository: true,
  },
  harness: {
    dir: "tools/harness",
    full: [
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      "vitest.config.ts",
    ],
  },
};

function specs(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...specs(path));
    } else if (
      entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".live.spec.ts")
    ) {
      found.push(path);
    }
  }
  return found;
}

function readers(pkgDir, staged) {
  const prefixes = new Set();
  for (const file of staged) {
    const [top, sub] = file.split("/");
    if (top === "infra" || top === "apps") {
      prefixes.add(sub === undefined ? top : `${top}/${sub}`);
    }
  }
  if (prefixes.size === 0) {
    return [];
  }
  const out = [];
  let list = [];
  try {
    list = specs(join(root, pkgDir, "src"));
  } catch {
    return out;
  }
  for (const spec of list) {
    const text = readFileSync(spec, "utf8");
    const hit = [...prefixes].some((p) => {
      const [top] = p.split("/");
      return (
        text.includes(p) ||
        text.includes(`"${top}"`) ||
        text.includes(`${top}/"`)
      );
    });
    if (hit) {
      out.push(relative(join(root, pkgDir), spec));
    }
  }
  return out;
}

function isSpec(file) {
  return file.endsWith(".spec.ts") && !file.endsWith(".live.spec.ts");
}

function ownSpecs(pkgDir, file) {
  const name = basename(file, ".ts");
  const dir = dirname(file);
  let entries = [];
  try {
    entries = readdirSync(join(root, pkgDir, dir));
  } catch {
    return [];
  }
  return entries
    .filter(
      (entry) =>
        isSpec(entry) &&
        (entry === `${name}.spec.ts` || entry.startsWith(`${name}-`)),
    )
    .map((entry) => join(dir, entry));
}

function selectRelated(pkgDir, tsFiles) {
  const selected = new Set();
  for (const file of tsFiles) {
    if (file.endsWith(".live.spec.ts")) {
      continue;
    }
    if (file.endsWith(".spec.ts")) {
      selected.add(file);
      continue;
    }
    const own = ownSpecs(pkgDir, file);
    for (const spec of own) {
      selected.add(spec);
    }
    if (own.length === 0 && !file.endsWith("-support.ts")) {
      selected.add(file);
    }
  }
  return selected;
}

export function plan(name, staged) {
  const pkg = PACKAGES[name];
  const prefix = `${pkg.dir}/`;
  const own = staged
    .filter((f) => f.startsWith(prefix))
    .map((f) => f.slice(prefix.length));
  if (own.some((f) => pkg.full.includes(f))) {
    return { mode: "full", files: [] };
  }
  const files = selectRelated(
    pkg.dir,
    own.filter((f) => f.endsWith(".ts")),
  );
  if (pkg.readsRepository) {
    for (const spec of readers(pkg.dir, staged)) {
      files.add(spec);
    }
  }
  return files.size === 0
    ? { mode: "none", files: [] }
    : { mode: "related", files: [...files].sort() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = readFileSync(0, "utf8").split("\n").filter(Boolean);
  const { mode, files } = plan(process.argv[2], input);
  process.stdout.write(`${[mode, ...files].join("\n")}\n`);
}
