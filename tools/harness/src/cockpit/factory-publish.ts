import { join } from "node:path";
import { factoryPartsOf, type FactoryReadInput } from "./factory-reads.js";
import { factoryRecordOf } from "./factory-record.js";
import {
  checkedFile,
  SCHEMA_DIR,
  unsafeTextsOf,
  type CheckInput,
} from "./lane-publish.js";
import type { Outcome } from "./publish.js";

export type FactoryCheckInput = FactoryReadInput & CheckInput;

type FactoryRecord = Exclude<
  ReturnType<typeof factoryRecordOf>,
  string
>["record"];

export type CheckedFactoryRecord =
  | { ok: true; record: FactoryRecord; stderr: string[] }
  | { ok: false; stderr: string[] };

const refused = (line: string): CheckedFactoryRecord => ({
  ok: false,
  stderr: [`${line}\n`],
});

function fieldLine(
  { pointer, rule }: { pointer: string; rule: string },
  record: FactoryRecord,
): string {
  const [, index] = /^\$\.owner\[(\d+)\]/.exec(pointer) ?? [];
  const url = record.owner[Number(index)]?.url;
  const item = url === undefined ? "" : `, ${url}`;
  return `${pointer}: ${rule} rule${item}`;
}

async function redactionRefusal(
  input: FactoryCheckInput,
  record: FactoryRecord,
  texts: [string, string][],
): Promise<string | undefined> {
  const unsafe = await unsafeTextsOf(input, texts, "factory-redaction.json");
  if (typeof unsafe === "string") {
    return unsafe;
  }
  const lines = unsafe.map((each) => fieldLine(each, record));
  return lines.length === 0
    ? undefined
    : `The factory record is not clean. Nothing is posted. Fix the source of each field, a title of a waiting item, a release tag, a tier label or a host name:\n${lines.join("\n")}`;
}

export async function checkedFactoryRecordOf(
  input: FactoryCheckInput,
): Promise<CheckedFactoryRecord> {
  const parts = await factoryPartsOf(input);
  if (typeof parts === "string") {
    return refused(parts);
  }
  const draft = factoryRecordOf(parts);
  if (typeof draft === "string") {
    return refused(draft);
  }
  const unclean = await redactionRefusal(input, draft.record, draft.texts);
  if (unclean !== undefined) {
    return refused(unclean);
  }
  const schema = await checkedFile(
    input,
    "factory-record.json",
    draft.record,
    (path) => [
      join(input.root, SCHEMA_DIR, "check-cli.mjs"),
      join(input.root, SCHEMA_DIR, "factory-record.schema.json"),
      path,
    ],
  );
  const stderr = parts.main.causes.map(
    (cause) => `The state of main is not known. ${cause}\n`,
  );
  return schema.code === 0
    ? { ok: true, record: draft.record, stderr }
    : { ok: false, stderr: [schema.stderr] };
}

export async function factoryDryRunOf(
  input: FactoryCheckInput,
): Promise<Outcome> {
  const checked = await checkedFactoryRecordOf(input);
  return checked.ok
    ? {
        ok: true,
        stdout: `${JSON.stringify(checked.record, null, 2)}\n`,
        stderr: checked.stderr,
      }
    : checked;
}
