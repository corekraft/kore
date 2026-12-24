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
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the stored bytes are not a gzip stream or is damaged (${reason}), so nothing was loaded; pick another backup. If every backup fails this way, check that the manifest names gzip only for a gzip object`,
      { cause: error },
    );
  }
}
