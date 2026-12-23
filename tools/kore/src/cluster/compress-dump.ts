import { gunzipSync, gzipSync } from "node:zlib";

export function gzipDump(plaintext: string): Buffer {
  return gzipSync(Buffer.from(plaintext, "utf8"));
}

const DATA_ERROR_CODES = new Set(["Z_DATA_ERROR", "Z_BUF_ERROR"]);

export function gunzipDump(bytes: Buffer): string {
  try {
    return gunzipSync(bytes).toString("utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === undefined || !DATA_ERROR_CODES.has(code)) {
      throw error;
    }
    throw new Error(
      "the stored bytes are not a gzip stream, so nothing was loaded; check that the backup's manifest names gzip only for a gzip object, and pick another backup if it does not",
      { cause: error },
    );
  }
}
