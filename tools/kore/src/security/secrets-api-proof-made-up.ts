export const proofMadeUpName = "made-up-proof-value";
export const proofMadeUpOtherName = "made-up-proof-other";
export const proofReaderName = "made-up-reader";
export const proofNoRightName = "made-up-no-right";
export const madeUpEnvironment = "local";
export interface MadeUpValues {
  refused: string;
  first: string;
  second: string;
}

export interface MadeUpInput extends MadeUpValues {
  rootToken: string;
  writer: string;
}

export const proofAuditDevice = "made-up-file";
export const proofAuditPath = "/tmp/secrets-api-proof-audit.log";

export function openBaoServerConfig(): string {
  return [
    `audit "file" "${proofAuditDevice}" {`,
    "  options {",
    `    file_path = "${proofAuditPath}"`,
    "  }",
    "}",
    "",
  ].join("\n");
}

export interface ProofAnswer {
  status: number;
  body: string;
}

export interface ReaderAnswer {
  status: number;
  equal: boolean;
}

export interface MadeUpAnswers {
  writerWrites: ProofAnswer;
  badValueWrite: ProofAnswer;
  badValueVersionBefore: number | undefined;
  badValueVersionAfter: number | undefined;
  readerRead: ReaderAnswer;
  secondWrite: ProofAnswer;
  readerReadAfterSecond: ReaderAnswer;
  noRightRead: ProofAnswer;
  otherPathRead: ProofAnswer;
  auditFile: string;
}

export interface MadeUpCheck {
  name: string;
  holds: boolean;
  detail: string;
}

export const madeUpCheckNames = {
  writerWritesMadeUp:
    "the test writer writes a made-up value under a made-up- name, and the answer is 200 with no value",
  refusesPlainValueUnderMadeUpName:
    "a write of a plain value under a made-up- name is refused with 400 and no value",
  refusesPlainValueKeepsVersion:
    "the refused 400 write of a plain value under a made-up- name leaves the store entry at the same version",
  readerReadsValue:
    "the test reader reads its one path with status 200, and the value it reads is the one written",
  secondWriteChangesValue:
    "a second write is answered 200 with no value, and the reader reads the new value",
  refusesReaderWithNoRight:
    "a second reader with no right is refused with 403 and no value",
  refusesReaderOtherPath:
    "the first reader is refused with 403 on another path and no value",
  auditHoldsOneReadLine:
    "the audit file holds one read line of the reader on its path, and no made-up value in clear text",
} as const;

export function openBaoKvPath(suborg: string, secretPath: string): string {
  return `kore-suborgs/data/${suborg}/${secretPath}`;
}

export function madeUpChartLine(): string {
  return "The chart value madeUpValues is on for this run, in the local environment. This is a chart value, not an activation of the flag secrets-api-made-up-values.";
}

export function readerLine(
  path: string,
  status: number,
  equal: boolean,
): string {
  return `The reader read ${path}: status ${status}, equal: ${equal ? "yes" : "no"}.`;
}

export function reportMadeUp(
  report: (line: string) => void,
  answers: { readerRead: ReaderAnswer; readerReadAfterSecond: ReaderAnswer },
  readPath: string,
): void {
  report(madeUpChartLine());
  for (const read of [answers.readerRead, answers.readerReadAfterSecond]) {
    report(readerLine(readPath, read.status, read.equal));
  }
}

interface AuditEntry {
  type?: string;
  request?: { operation?: string; path?: string };
  auth?: { display_name?: string };
}

function parseAuditLine(line: string): AuditEntry | undefined {
  try {
    return (JSON.parse(line) as AuditEntry | null) ?? undefined;
  } catch {
    return undefined;
  }
}

function isReadOf(line: string, reader: string, path: string): boolean {
  const entry = parseAuditLine(line);
  const display = entry?.auth?.display_name;
  return (
    entry?.type === "response" &&
    entry.request?.operation === "read" &&
    entry.request.path === path &&
    typeof display === "string" &&
    display.endsWith(reader)
  );
}

export function countAuditReads(
  text: string,
  reader: string,
  path: string,
): number {
  return text.split("\n").filter((line) => isReadOf(line, reader, path)).length;
}

export function madeUpChecks(
  answers: MadeUpAnswers,
  values: readonly string[],
  readPath: string,
): MadeUpCheck[] {
  const holdsValue = (text: string) =>
    values.some((value) => text.includes(value));
  const refusedWith = (answer: ProofAnswer, status: number) =>
    answer.status === status && !holdsValue(answer.body);
  const readsWritten = (read: ReaderAnswer) =>
    read.status === 200 && read.equal;
  const readLines = countAuditReads(
    answers.auditFile,
    proofReaderName,
    readPath,
  );
  return [
    {
      name: madeUpCheckNames.writerWritesMadeUp,
      holds:
        answers.writerWrites.status === 200 &&
        !holdsValue(answers.writerWrites.body),
      detail: `the made-up write answered ${answers.writerWrites.status}, or its answer holds a made-up value`,
    },
    {
      name: madeUpCheckNames.refusesPlainValueUnderMadeUpName,
      holds: refusedWith(answers.badValueWrite, 400),
      detail: `the write of a plain value under the made-up name answered ${answers.badValueWrite.status}, or its answer holds a made-up value`,
    },
    {
      name: madeUpCheckNames.refusesPlainValueKeepsVersion,
      holds:
        answers.badValueVersionBefore !== undefined &&
        answers.badValueVersionBefore === answers.badValueVersionAfter,
      detail: `the 400 write of a plain value under a made-up- name to ${readPath} had version ${answers.badValueVersionBefore ?? "none"} before it and ${answers.badValueVersionAfter ?? "none"} after it`,
    },
    {
      name: madeUpCheckNames.readerReadsValue,
      holds: readsWritten(answers.readerRead),
      detail: `the reader's first read answered ${answers.readerRead.status}, or the value it read is not the one written`,
    },
    {
      name: madeUpCheckNames.secondWriteChangesValue,
      holds:
        answers.secondWrite.status === 200 &&
        !holdsValue(answers.secondWrite.body) &&
        readsWritten(answers.readerReadAfterSecond),
      detail: `the second write answered ${answers.secondWrite.status}, or the reader's read after it answered ${answers.readerReadAfterSecond.status} without the new value`,
    },
    {
      name: madeUpCheckNames.refusesReaderWithNoRight,
      holds: refusedWith(answers.noRightRead, 403),
      detail: `the second reader's read answered ${answers.noRightRead.status}, or its answer holds a made-up value`,
    },
    {
      name: madeUpCheckNames.refusesReaderOtherPath,
      holds: refusedWith(answers.otherPathRead, 403),
      detail: `the first reader's read of another path answered ${answers.otherPathRead.status}, or its answer holds a made-up value`,
    },
    {
      name: madeUpCheckNames.auditHoldsOneReadLine,
      holds: readLines >= 1 && !holdsValue(answers.auditFile),
      detail: `the audit file holds ${readLines} read lines of the reader on the path, not 1 or more, or it holds a made-up value`,
    },
  ];
}
