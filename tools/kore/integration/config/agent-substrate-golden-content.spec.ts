import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { zstdCompressSync } from "node:zlib";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";

const sparse = Buffer.from(
  [
    "QVRFU1BSU0UCAAAAKLUv/aQAABAAtAAAYAAAQADwDwAAAAAAYQIQAuR/dM5BBFQAAAABVAAP",
    "M/3/9H9UAAAAAVQAEDP9fwGAVAAAAAFUABAz/X8BgFQAAAABVAAQM/1/AYBUAAAAAVQAEDP9",
    "fwGAVAAAAAFUABAz/X8BgFQAAAABVAAQM/1/AYBUAAAAAVQAEDP9fwGAVAAAAAFUABAz/X8B",
    "gFQAAAABVAAQM/1/AYBUAAAAAVQAEDP9fwGAVAAAAAFUABAz/X8BgFQAAAABVAAQM/1/AYBU",
    "AAAAAVQAEDP9fwGARQEAFAEAACAQbWFkZS11cCBwYWdlcwUAwk/xgE38KoNlwN8OXgEXANC1",
    "FWBBW5QotS/9JDCFAABIAP//////////AVQBAiIIAdM34g==",
  ].join(""),
  "base64",
);

const sha256 = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

async function measure(name: string, data: Buffer) {
  const url = pathToFileURL(join(await findRoot(), scripts, "content.mjs"));
  const { digests } = await import(url.href);
  async function* chunks() {
    yield data.subarray(0, 5);
    yield data.subarray(5);
  }
  return digests(name, chunks());
}

function stream(...values: (number | Buffer)[]) {
  const parts = values.map((value) => {
    if (typeof value !== "number") {
      return value;
    }
    const integer = Buffer.alloc(8);
    integer.writeBigInt64LE(BigInt(value));
    return integer;
  });
  return Buffer.concat([
    Buffer.from("ATESPRSE"),
    Buffer.from([2, 0, 0, 0]),
    zstdCompressSync(Buffer.concat(parts)),
  ]);
}

function measured(data: Buffer, content: Buffer) {
  return {
    size: data.length,
    sha256: sha256(data),
    contentSize: content.length,
    contentSha256: sha256(content),
  };
}

test("measures the file that the encoder of Agent Substrate packed in its sparse format", async () => {
  const unpacked = Buffer.alloc(4 << 20);
  unpacked.fill("a", 0, (1 << 20) - 4096);
  unpacked.write("made-up pages", 2 << 20);
  expect(await measure("pages.img.zstd", sparse)).toEqual(
    measured(sparse, unpacked),
  );
});

test("measures the file in a plain zstd object", async () => {
  const file = Buffer.from("made-up checkpoint state");
  const packed = zstdCompressSync(file);
  expect(await measure("checkpoint.img.zstd", packed)).toEqual(
    measured(packed, file),
  );
});

test("takes the manifest as the store holds it", async () => {
  const manifest = Buffer.from('{"snapshotFiles":[]}');
  expect(await measure("manifest.json", manifest)).toEqual(
    measured(manifest, manifest),
  );
});

test.each([
  ["that is cut short", sparse.subarray(0, sparse.length - 20), ""],
  [
    "of another sparse version",
    Buffer.concat([
      sparse.subarray(0, 8),
      Buffer.from([3, 0, 0, 0]),
      sparse.subarray(12),
    ]),
    "sparse format version 3",
  ],
  ["that is no zstd stream", Buffer.from("plain bytes, not a snapshot"), ""],
  [
    "with an extent outside its size",
    stream(10, 5, 100, Buffer.alloc(100), -1),
    "outside its size",
  ],
  ["with bytes after its end mark", stream(4, -1, 7), "after its end mark"],
  [
    "that stops inside an extent",
    stream(10, 0, 10, Buffer.alloc(3)),
    "before its end mark",
  ],
])(
  "refuses a snapshot file %s, names the file and says what to do",
  async (_, data, cause) => {
    const refusal = await measure("pages.img.zstd", data).catch(
      (error: Error) => error,
    );
    expect(refusal.message).toMatch(
      /^Cannot read or unpack the snapshot file pages\.img\.zstd: .+\. Run the Job again\. If the cause repeats, ask agent-runtime\.$/,
    );
    expect(refusal.message).toContain(cause);
    expect(refusal.cause).toBeInstanceOf(Error);
  },
);
