import { join } from "node:path";
import { factoryPartsOf, type FactoryReadInput } from "./factory-reads.js";
import { factoryRecordOf } from "./factory-record.js";
import { titlesHeldOf, withNotices } from "./held-titles.js";
import {
  checkedFile,
  SCHEMA_DIR,
  unsafeTextsOf,
  type CheckInput,
} from "./lane-publish.js";
import type { Outcome } from "./publish.js";
import { REWORD_FIX } from "./redaction.js";

export type FactoryCheckInput = FactoryReadInput & CheckInput;

type FactoryRecord = Exclude<
  ReturnType<typeof factoryRecordOf>,
  string
>["record"];

export type CheckedFactoryRecord =
  | { ok: true; record: FactoryRecord; notices: string[] }
  | { ok: false; stderr: string[] };

const refused = (line: string): CheckedFactoryRecord => ({
  ok: false,
  stderr: [`${line}\n`],
});

async function redactedRecordOf(
  input: FactoryCheckInput,
  record: FactoryRecord,
  texts: [string, string][],
): Promise<{ record: FactoryRecord; notices: string[] } | string> {
  const unsafe = await unsafeTextsOf(input, texts, "factory-redaction.json");
  if (typeof unsafe === "string") {
    return unsafe;
  }
  const held = titlesHeldOf(
    unsafe,
    /^\$\.owner\[(\d+)\]\.text$/,
    (index) => record.owner[index]!.url,
  );
  const lines = held.others.map(
    ({ pointer, rule }) => `${pointer}: ${rule} rule`,
  );
  if (lines.length > 0) {
    return `The factory record is not clean. Nothing is posted. Fix the source of each field, a release tag, a tier label or a host name. ${REWORD_FIX}\n${lines.join("\n")}`;
  }
  const owner = record.owner.map((item, index) => ({
    ...item,
    text: held.texts.get(index) ?? item.text,
  }));
  return { record: { ...record, owner }, notices: held.notices };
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
  const redacted = await redactedRecordOf(input, draft.record, draft.texts);
  if (typeof redacted === "string") {
    return refused(redacted);
  }
  const { record, notices } = redacted;
  const schema = await checkedFile(
    input,
    "factory-record.json",
    record,
    (path) => [
      join(input.root, SCHEMA_DIR, "check-cli.mjs"),
      join(input.root, SCHEMA_DIR, "factory-record.schema.json"),
      path,
    ],
  );
  const causes = parts.main.causes.map(
    (cause) => `The state of main is not known. ${cause}\n`,
  );
  return schema.code === 0
    ? { ok: true, record, notices: [...causes, ...notices] }
    : { ok: false, stderr: [schema.stderr] };
}

export async function factoryDryRunOf(
  input: FactoryCheckInput,
): Promise<Outcome> {
  const checked = await checkedFactoryRecordOf(input);
  if (!checked.ok) {
    return checked;
  }
  const stdout = `${JSON.stringify(checked.record, null, 2)}\n`;
  return withNotices({ ok: true, stdout }, checked.notices);
}
