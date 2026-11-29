// The owner's product ranking as the repository holds it (#2226): read by the real loader, checked by the schema, and read against the real capability lists. The five cross-domain products carry the values the owner replied, and each capability that serves exactly one ranked product carries that product's value; a capability serving several ranked products has no entry of its own and inherits per product.
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readDomainDocuments, type TreeDeps } from "../../src/kb/index.js";
import { RANKING_PATH, parseRanking, type Rank } from "../../src/plan/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

/** The owner's reply on #2226: each cross-domain product's value and time-criticality. */
const OWNER_RANKED: ReadonlyMap<string, Rank> = new Map([
  ["ship-an-app", { value: 13, timeCriticality: "urgent" }],
  ["rebuild-the-box", { value: 8, timeCriticality: "normal" }],
  ["names-on-vps", { value: 5, timeCriticality: "normal" }],
  ["host-maintenance", { value: 3, timeCriticality: "normal" }],
  ["suborg-sandbox", { value: 2, timeCriticality: "normal" }],
]);

/** Every tracked file under docs/domains, read from the checkout, as the domain loader reads a tree. */
function domainTree(): TreeDeps {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        files.push(relative(repo, full));
      }
    }
  };
  walk(join(repo, "docs/domains"));
  const tree: TreeDeps = {
    files: () => files,
    read: (path) => readFileSync(join(repo, path), "utf8"),
  };
  return tree;
}

const ranking = () =>
  parseRanking(readFileSync(resolve(repo, RANKING_PATH), "utf8"), RANKING_PATH);

test("the ranking file passes the schema check and ranks the five cross-domain products the owner ranked", () => {
  expect(ranking().products).toEqual(OWNER_RANKED);
});

test("a capability serving one ranked product is pre-filled with that product's value and time-criticality", () => {
  const { capabilities, problems } = readDomainDocuments(domainTree());
  expect(problems).toEqual([]);
  const single = capabilities.filter(
    (cap) => cap.products.filter((p) => OWNER_RANKED.has(p)).length === 1,
  );
  expect(single.length).toBeGreaterThan(0);
  for (const cap of single) {
    const [product = ""] = cap.products.filter((p) => OWNER_RANKED.has(p));
    expect(ranking().capabilities.get(cap.id), cap.id).toEqual(
      OWNER_RANKED.get(product),
    );
  }
});

test("a capability serving several ranked products has no entry of its own, so it inherits per product", () => {
  const { capabilities } = readDomainDocuments(domainTree());
  const several = capabilities.filter(
    (cap) => cap.products.filter((p) => OWNER_RANKED.has(p)).length > 1,
  );
  expect(several.length).toBeGreaterThan(0);
  for (const cap of several) {
    expect(ranking().capabilities.has(cap.id), cap.id).toBe(false);
  }
});

test("the ranking names no capability that no domain lists", () => {
  const known = new Set(
    readDomainDocuments(domainTree()).capabilities.map((cap) => cap.id),
  );
  for (const id of ranking().capabilities.keys()) {
    expect(known.has(id), id).toBe(true);
  }
});
