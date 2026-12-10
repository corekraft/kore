import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../../", import.meta.url);
const FLAG = "light-path";

type Catalog = { flags: { name: string; kind: string; applies: string[] }[] };
const readText = (path: string): string =>
  readFileSync(new URL(path, ROOT), "utf8");

describe("the light-path flag", () => {
  it("is declared as a harness flag that applies only to local", () => {
    const catalog: Catalog = JSON.parse(readText("infra/catalog/flags.yaml"));
    const entry = catalog.flags.find((flag) => flag.name === FLAG);

    expect(entry).toEqual({ name: FLAG, kind: "harness", applies: ["local"] });
  });
});
