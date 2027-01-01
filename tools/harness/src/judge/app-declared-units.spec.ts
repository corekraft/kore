import { describe, expect, it } from "vitest";
import {
  placeUnits,
  scanApp,
  type AppScan,
  type Unit,
} from "./app-declared-units.js";
import { file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const FLAG = "grants.a";
const GATE = `@ConditionalOnProperty(name = ["${FLAG}"], havingValue = "true")`;

const scanOf = (body: string): AppScan =>
  scanApp("grants", [file(PATH, [])], new Map([[PATH, body]]));

const unitNamed = (scan: AppScan, name: string): Unit => {
  const unit = scan.units.find((u) => u.name === name);
  if (unit === undefined) {
    throw new Error(`no unit named ${name} in the scan`);
  }
  return unit;
};

describe("placeUnits puts a gate on the class it stands on", () => {
  const body = [
    "package dev.kore.grants",
    "",
    "class Ungated {",
    "}",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Int = 1",
    "}",
  ].join("\n");

  it("places the gate on the class after it, and leaves the class before it ungated", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.has(unitNamed(scan, "Gated").key)).toBe(true);
    expect(placed.has(unitNamed(scan, "Ungated").key)).toBe(false);
  });
});

describe("placeUnits reaches a class that a gated class names, and gives the line that names it", () => {
  const body = [
    "package dev.kore.grants",
    "",
    "class Ungated {",
    "}",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Ungated = Ungated()",
    "}",
  ].join("\n");

  it("places the named class with the gated class's line as its reference", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "Ungated").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
  });
});
