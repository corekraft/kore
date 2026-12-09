import { describe, expect, it } from "vitest";
import { upstreamGates, type GateTexts } from "./upstream-gate.js";
import { offEverywhere, upstreamGateModeOf } from "./upstream-gate.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const ROUTED = "    backup: async () => dataBackupCommand(),";
const OFF = new Set(["database-backups"]);

const REFUSING = [
  "function notBuilt(subject: string, flag: string, ticket: number): Error {",
  "  return new Error(`${subject} is not built yet, gated by ${flag}, built by #${ticket}`);",
  "}",
  "",
  "export function dataBackupCommand(): never {",
  '  throw notBuilt("kore data backup", "database-backups", 1649);',
  "}",
  "",
].join("\n");

const texts = (before: string, after: string = before): GateTexts => ({
  before: new Map([[PATH, before]]),
  after: new Map([[PATH, after]]),
});

const routing = file(PATH, [[ctx("const actions = {"), add(ROUTED)]]);

describe("upstreamGates matches a diff that calls a refusal on a flag declared off everywhere", () => {
  it("matches a changed file whose added line calls a base function that refuses first on the off flag", () => {
    expect(upstreamGates([routing], OFF, texts(REFUSING))).toEqual([
      { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
    ]);
  });

  it("is empty when the flag is not off everywhere", () => {
    expect(upstreamGates([routing], new Set(), texts(REFUSING))).toEqual([]);
  });

  it("is empty when the call sits on a removed line only", () => {
    const removed = file(PATH, [[ctx("const actions = {"), del(ROUTED)]]);
    expect(upstreamGates([removed], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the call is a member call on another object", () => {
    const member = file(PATH, [
      [
        ctx("const actions = {"),
        add("    backup: async () => store.dataBackupCommand(),"),
      ],
    ]);
    expect(upstreamGates([member], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the added line declares the function rather than calling it", () => {
    const declared = file(PATH, [
      [
        ctx("const actions = {"),
        add("export function dataBackupCommand(): never {"),
      ],
    ]);
    expect(upstreamGates([declared], OFF, texts(REFUSING))).toEqual([]);
  });
});

describe("upstreamGates ignores a gate name that sits in a comment, a string or a declaration", () => {
  it("is empty when the gate name sits only in a line comment on an added line", () => {
    const commented = file(PATH, [
      [
        ctx("const actions = {"),
        add("    // backup: async () => dataBackupCommand(),"),
        add("    backup: async () => workingBackup(),"),
      ],
    ]);
    expect(upstreamGates([commented], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the gate name sits only in a block comment on an added line", () => {
    const commented = file(PATH, [
      [ctx("const actions = {"), add("    /* backup: dataBackupCommand() */")],
    ]);
    expect(upstreamGates([commented], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the gate name sits only in a string literal on an added line", () => {
    const quoted = file(PATH, [
      [
        ctx("const actions = {"),
        add('    backup: async () => describe("dataBackupCommand()"),'),
      ],
    ]);
    expect(upstreamGates([quoted], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the added line declares a method of the gate's name with no call", () => {
    const method = file(PATH, [
      [ctx("class Backups {"), add("  dataBackupCommand(): never {")],
    ]);
    expect(upstreamGates([method], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the change replaces a working call with the gate call in the same hunk", () => {
    const replaced = file(PATH, [
      [
        ctx("const actions = {"),
        del("    backup: async () => workingBackup(),"),
        add(ROUTED),
      ],
    ]);
    expect(upstreamGates([replaced], OFF, texts(REFUSING))).toEqual([]);
  });

  it("still matches when the removed line in the same hunk holds no call", () => {
    const replaced = file(PATH, [
      [
        ctx("const actions = {"),
        del("    backup: async () => undefined,"),
        add(ROUTED),
      ],
    ]);
    expect(upstreamGates([replaced], OFF, texts(REFUSING))).toEqual([
      { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
    ]);
  });
});

const CALLER = "tools/kore/src/cli/commands-backup-routes.ts";
const IMPORTED =
  'import { dataBackupCommand } from "./commands-backup-data.js";';
const OTHER_MODULE = 'import { dataBackupCommand } from "./commands-other.js";';
const ALIASED =
  'import { dataBackupCommand as backup } from "./commands-backup-data.js";';
const ROUTE_CALL = "    backup: async () => backup(),";

const callerTexts = (caller: string): GateTexts => ({
  before: new Map([[PATH, REFUSING]]),
  after: new Map([
    [PATH, REFUSING],
    [CALLER, `${caller}\nconst actions = {\n${ROUTED}\n};\n`],
  ]),
});

describe("upstreamGates matches a call only to the gate it names, never to a same-named function in another file", () => {
  it("is empty when another changed file calls a name that the gate file refuses on, with no import of it", () => {
    const caller = file(CALLER, [[ctx("const actions = {"), add(ROUTED)]]);
    const gate = file(PATH, []);
    expect(
      upstreamGates([caller, gate], OFF, callerTexts("const unrelated = 1;")),
    ).toEqual([]);
  });

  it("matches a call in another changed file that imports the name from the gate file", () => {
    const caller = file(CALLER, [[ctx("const actions = {"), add(ROUTED)]]);
    const gate = file(PATH, []);
    expect(upstreamGates([caller, gate], OFF, callerTexts(IMPORTED))).toEqual([
      { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
    ]);
  });

  it("is empty when the same name is imported from another module", () => {
    const caller = file(CALLER, [[ctx("const actions = {"), add(ROUTED)]]);
    const gate = file(PATH, []);
    expect(
      upstreamGates([caller, gate], OFF, callerTexts(OTHER_MODULE)),
    ).toEqual([]);
  });

  it("matches a call through an alias that imports the name from the gate file", () => {
    const caller = file(CALLER, [[ctx("const actions = {"), add(ROUTE_CALL)]]);
    const gate = file(PATH, []);
    expect(upstreamGates([caller, gate], OFF, callerTexts(ALIASED))).toEqual([
      { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
    ]);
  });
});

describe("upstreamGates refuses a refusal that is not a plain first-statement refusal of a changed file", () => {
  it("is empty when the refusal is not the first statement of the function", () => {
    const later = REFUSING.replace(
      '  throw notBuilt("kore data backup", "database-backups", 1649);',
      '  record("attempt");\n  throw notBuilt("kore data backup", "database-backups", 1649);',
    );
    expect(upstreamGates([routing], OFF, texts(later))).toEqual([]);
  });

  it("is empty when the first statement names no flag that is off everywhere", () => {
    const unnamed = REFUSING.replace('"database-backups"', '"kore data"');
    expect(upstreamGates([routing], OFF, texts(unnamed))).toEqual([]);
  });

  it("is empty when the function is declared twice in its file", () => {
    expect(
      upstreamGates([routing], OFF, texts(`${REFUSING}\n${REFUSING}`)),
    ).toEqual([]);
  });

  it("is empty when the head no longer refuses on the same flag", () => {
    const head = REFUSING.replace(
      '  throw notBuilt("kore data backup", "database-backups", 1649);',
      "  return undefined as never;",
    );
    expect(upstreamGates([routing], OFF, texts(REFUSING, head))).toEqual([]);
  });

  it("is empty when the head refuses on a different flag from the base", () => {
    const head = REFUSING.replace("database-backups", "openbao-snapshots");
    expect(
      upstreamGates(
        [routing],
        new Set(["database-backups", "openbao-snapshots"]),
        texts(REFUSING, head),
      ),
    ).toEqual([]);
  });

  it("is empty when the gate file is not one of the changed sources", () => {
    const elsewhere = file("tools/kore/src/cli/other.ts", [
      [ctx("const actions = {"), add(ROUTED)],
    ]);
    expect(upstreamGates([elsewhere], OFF, texts(REFUSING))).toEqual([]);
  });

  it("is empty when the braces of the function do not balance", () => {
    const open = REFUSING.replace(/\}\n$/, "");
    expect(upstreamGates([routing], OFF, texts(open))).toEqual([]);
  });

  it("is empty when the base has no text for the gate file, as for a file the diff adds", () => {
    expect(
      upstreamGates([routing], OFF, {
        before: new Map(),
        after: new Map([[PATH, REFUSING]]),
      }),
    ).toEqual([]);
  });
});

describe("offEverywhere reads a flag as off only when every overlay that declares it gives false", () => {
  it("counts a flag false in each overlay that declares it, and absent from the rest", () => {
    expect(
      offEverywhere([
        { features: {} },
        { features: { "database-backups": false } },
      ]),
    ).toEqual(new Set(["database-backups"]));
  });

  it("does not count a flag that is true in any overlay", () => {
    expect(
      offEverywhere([
        { features: { "database-backups": true } },
        { features: { "database-backups": false } },
      ]),
    ).toEqual(new Set());
  });

  it("does not count a flag whose value is not the boolean false", () => {
    expect(
      offEverywhere([{ features: { "database-backups": "false" } }]),
    ).toEqual(new Set());
  });

  it("counts nothing when an overlay's features cannot be read", () => {
    expect(
      offEverywhere([
        { features: null },
        { features: { "database-backups": false } },
      ]),
    ).toEqual(new Set());
  });
});

describe("upstreamGateModeOf enforces the upstream rule only when its row says enforce", () => {
  it("reads audit when the rule has no row, so an unlisted rule blocks nothing", () => {
    expect(upstreamGateModeOf([])).toBe("audit");
  });

  it("reads audit when the row says audit", () => {
    expect(
      upstreamGateModeOf([{ rule: "judge-upstream-gate", mode: "audit" }]),
    ).toBe("audit");
  });

  it("reads enforce only when the row says enforce", () => {
    expect(
      upstreamGateModeOf([{ rule: "judge-upstream-gate", mode: "enforce" }]),
    ).toBe("enforce");
  });
});
