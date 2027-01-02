import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const exampleFile = "tools/kore/src/lanes-proof/example-changes.json";
export const exampleCaller = "kore-lanes-proof --example";

export interface ExampleChange {
  kind: string;
  body: Record<string, unknown>;
}

export async function loadExample(root: string): Promise<ExampleChange[]> {
  const path = join(root, exampleFile);
  const text = await readFile(path, "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        throw new Error(
          `The example file is missing at ${path}. Restore it from the checkout, then run \`kore lanes-proof up --example\` again.`,
        );
      }
      throw error;
    },
  );
  return JSON.parse(text) as ExampleChange[];
}

const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;

export function exampleSql(changes: ExampleChange[], recordedAt: string): string {
  const rows = changes.map(
    ({ kind, body }, index) =>
      `(${index + 1}, ${literal(kind)}, ${literal(JSON.stringify(body))}::jsonb, ${literal(exampleCaller)}, ${literal(recordedAt)})`,
  );
  return `BEGIN;\nINSERT INTO wayfinder_changes (version, kind, body, caller, recorded_at) VALUES\n${rows.join(",\n")};\nCOMMIT;\n`;
}

export type ExampleRun = (args: string[], options: { input: string }) => Promise<unknown>;

const psql = ["exec", "-T", "db", "psql", "-v", "ON_ERROR_STOP=1", "-q", "-U", "lanes", "-d", "lanes"];

export function exampleStep(
  run: ExampleRun,
  changes: ExampleChange[] | undefined,
  recordedAt: string,
): [string, () => Promise<unknown>][] {
  return changes === undefined
    ? []
    : [["the example", () => run(psql, { input: exampleSql(changes, recordedAt) })]];
}
