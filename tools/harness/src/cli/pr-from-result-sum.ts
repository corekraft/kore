import { createHash } from "node:crypto";

export const MODE = "100644";

export type SumFile =
  { path: string; content: Buffer } | { path: string; deleted: true };

const sha256 = (text: string | Buffer): string =>
  createHash("sha256").update(text).digest("hex");

const lineOf = (file: SumFile): string =>
  "content" in file
    ? `${file.path}\0${MODE}\0${sha256(file.content)}\n`
    : `${file.path}\0deleted\n`;

export function sumOf(
  ticket: number,
  base: string,
  files: readonly SumFile[],
): string {
  const ordered = [...files].sort((a, b) =>
    Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
  );
  return sha256(`${ticket}\n${base}\n${ordered.map(lineOf).join("")}`);
}
