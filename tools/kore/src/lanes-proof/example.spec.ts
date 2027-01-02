import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { exampleSql, exampleStep, loadExample } from "./example.js";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const changeKindsFile = fileURLToPath(
  new URL(
    "../../../../apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/ChangeKinds.kt",
    import.meta.url,
  ),
);
const exampleFile = fileURLToPath(
  new URL("./example-changes.json", import.meta.url),
);

interface ExampleChange {
  kind: string;
  body: Record<string, unknown>;
  caller: string;
}

function knownKinds(): Map<string, string[]> {
  const source = readFileSync(changeKindsFile, "utf8");
  return new Map(
    [...source.matchAll(/"([a-z-]+)" to listOf\(([^)]*)\)/g)].map(
      ([, kind = "", fields = ""]) => [
        kind,
        [...fields.matchAll(/"(\w+)"/g)].map(([, field = ""]) => field),
      ],
    ),
  );
}

function exampleChanges(): ExampleChange[] {
  return JSON.parse(readFileSync(exampleFile, "utf8")) as ExampleChange[];
}

test("each example change is a kind that the code knows, and carries each field that kind needs", () => {
  const known = knownKinds();
  const problems = exampleChanges().flatMap((change) => {
    const fields = known.get(change.kind);
    if (fields === undefined) {
      return [`${change.kind} is not a change kind that ChangeKinds defines`];
    }
    return fields
      .filter((field) => change.body[field] === undefined)
      .map((field) => `the ${change.kind} change has no ${field}`);
  });
  expect(problems).toEqual([]);
});

test("the example is one goal, one lane, five slices with files and two blockers", () => {
  const counts = new Map<string, number>();
  for (const { kind } of exampleChanges()) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  expect(Object.fromEntries(counts)).toEqual({
    "goal-created": 1,
    "lane-opened": 1,
    "slice-accepted": 5,
    "blocker-added": 2,
  });
});

test("the example writes its changes as versions 1 to 9, in the order of the file, in one transaction", async () => {
  const sql = exampleSql(await loadExample(repositoryRoot), "2027-01-02T10:00:00Z");
  expect(sql.startsWith("BEGIN;\n")).toBe(true);
  expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  const versions = [...sql.matchAll(/^\((\d+), /gm)].map(([, version = ""]) => Number(version));
  expect(versions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("an apostrophe in a value is doubled, so the statement stores the value whole", () => {
  const sql = exampleSql([{ kind: "goal-created", body: { title: "Don't stop" } }], "2027-01-02T10:00:00Z");
  expect(sql).toContain(`'{"title":"Don''t stop"}'::jsonb`);
});

test("the example step writes the changes through psql, and adds no step without changes", async () => {
  const run = vi.fn(async () => undefined);
  expect(exampleStep(run, undefined, "2027-01-02T10:00:00Z")).toEqual([]);
  const steps = exampleStep(run, [{ kind: "goal-created", body: {} }], "2027-01-02T10:00:00Z");
  expect(steps.map(([name]) => name)).toEqual(["the example"]);
  await steps[0]?.[1]();
  expect(run).toHaveBeenCalledWith(expect.arrayContaining(["exec", "-T", "db", "psql"]), {
    input: expect.stringContaining("INSERT INTO wayfinder_changes"),
  });
});

test("loadExample names the file that is missing, and the command that runs again", async () => {
  await expect(loadExample("/no/such/checkout")).rejects.toThrow(
    "The example file is missing at /no/such/checkout/tools/kore/src/lanes-proof/example-changes.json. Restore it from the checkout, then run `kore lanes-proof up --example` again.",
  );
});
