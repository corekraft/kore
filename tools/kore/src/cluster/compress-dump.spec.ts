import { describe, expect, it } from "vitest";
import { gunzipDump, gzipDump } from "./compress-dump.js";

const PLAIN = "CREATE TABLE t (id int);\nINSERT INTO t VALUES (1);\n";

describe("a dump compressed with gzip", () => {
  it("is read back as the same text it was written from", () => {
    expect(gunzipDump(gzipDump(PLAIN))).toBe(PLAIN);
  });

  it("refuses bytes that are not gzip, and does not put those bytes in its error", () => {
    const notGzip = Buffer.from("SECRET ROWS");

    expect(() => gunzipDump(notGzip)).toThrow(/not a gzip stream/);
    expect(() => gunzipDump(notGzip)).not.toThrow(/SECRET ROWS/);
  });

  it("keeps the zlib error as the cause of that refusal", () => {
    const error = (() => {
      try {
        gunzipDump(Buffer.from("SECRET ROWS"));
      } catch (caught) {
        return caught;
      }
      return undefined;
    })();

    expect(error).toHaveProperty("cause");
  });
});
