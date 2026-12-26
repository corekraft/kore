import { createHash } from "node:crypto";

export const BASE = "a".repeat(40);
export const MIB = 1024 * 1024;

export interface Entry {
  path: string;
  text?: string;
  mode?: string;
  deleted?: true;
}

const sha = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

export function digestOf(files: Entry[]): string {
  const sorted = [...files].sort((a, b) =>
    Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
  );
  const lines = sorted.map((file) =>
    file.deleted
      ? `${file.path}\0deleted\n`
      : `${file.path}\0${file.mode ?? "100644"}\0${sha(file.text ?? "")}\n`,
  );
  return sha(`1234\n${BASE}\n${lines.join("")}`);
}

export function resultOf(
  files: Entry[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const encoded = files.map((file) =>
    file.deleted
      ? { path: file.path, deleted: true }
      : {
          path: file.path,
          mode: file.mode ?? "100644",
          content: Buffer.from(file.text ?? "").toString("base64"),
        },
  );
  return {
    ticket: 1234,
    base: BASE,
    digest: digestOf(files),
    files: encoded,
    named: files.map((file) => file.path),
    ...overrides,
  };
}
