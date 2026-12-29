import type { Api } from "./manifest-source.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

export const REPO = "corekraft/kore";
export const VIEW = { baseSha: "base0", body: "the body", headSha: "head1" };
export const FLAG = "undercurrent.cockpit-screen";
export const PLATFORM = "gateway";
export const LOCAL = "infra/environments/local/environment.yaml";
export const PROD = "infra/environments/prod/environment.yaml";
const PROD_FLAGS = "infra/environments/prod/flags/undercurrent.json";
const MERGE_BASE = "merge0";

export const BASE_OVERLAYS: Record<string, string> = {
  [LOCAL]: JSON.stringify({ name: "local", features: {} }),
  [PROD]: JSON.stringify({
    name: "prod",
    production: true,
    features: { [PLATFORM]: false },
  }),
};

export function apiWith(
  texts: Record<string, string> = BASE_OVERLAYS,
  listing: string | Error = "local\nprod\n",
): Api {
  return async (args) => {
    const call = args.join(" ");
    if (call.includes("/compare/")) {
      return `${MERGE_BASE}\n`;
    }
    if (call.includes("contents/infra/environments?ref=")) {
      if (listing instanceof Error) {
        throw listing;
      }
      return listing;
    }
    const dir = /contents\/infra\/environments\/([^/?]+)\?ref=/.exec(call);
    if (dir !== null) {
      return `infra/environments/${dir[1]}/environment.yaml\n`;
    }
    const path = /contents\/([^?]+)\?ref=/.exec(call)?.[1];
    if (path !== undefined && path in texts) {
      return texts[path] ?? "";
    }
    throw new Error("HTTP 404: Not Found");
  };
}

const json = (flags: Record<string, boolean>) => JSON.stringify({ flags });

export const prodFlip = file(PROD, [
  [
    ctx('  "features": {'),
    del(`    "${PLATFORM}": false,`),
    add(`    "${PLATFORM}": true,`),
    ctx("  }"),
  ],
]);

export const prodAppFlagTurnOn = file(PROD_FLAGS, [
  [del(json({ [FLAG]: false })), add(json({ [FLAG]: true }))],
]);

export const localFlagEntered = file(LOCAL, [
  [ctx('  "features": {'), add(`    "${FLAG}": false,`), ctx("  }")],
]);

export const unrelated = file("tools/harness/src/judge/old-path.ts", [
  [del("const first = 1;")],
]);
