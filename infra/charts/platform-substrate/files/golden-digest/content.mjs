import { createHash } from "node:crypto";
import { Readable, pipeline } from "node:stream";
import { createZstdDecompress } from "node:zlib";

const manifest = "manifest.json";
const magic = "ATESPRSE";
const sparseVersion = 2;
const headerBytes = magic.length + 4;
const zeros = Buffer.alloc(1 << 20);

function meter() {
  const hash = createHash("sha256");
  let size = 0;
  return {
    add(part) {
      hash.update(part);
      size += part.length;
    },
    zeros(count) {
      for (let left = count; left > 0; left -= zeros.length) {
        this.add(zeros.subarray(0, Math.min(left, zeros.length)));
      }
    },
    done: () => ({ size, sha256: hash.digest("hex") }),
  };
}

function reader(source) {
  const iterator = source[Symbol.asyncIterator]();
  let held = Buffer.alloc(0);
  async function filled() {
    while (held.length === 0) {
      const { value, done } = await iterator.next();
      if (done) return false;
      held = value;
    }
    return true;
  }
  async function some(limit) {
    if (!(await filled())) {
      throw new Error("The snapshot file ends before its end mark.");
    }
    const part = held.subarray(0, limit);
    held = held.subarray(part.length);
    return part;
  }
  async function exactly(count) {
    const parts = [];
    for (let left = count; left > 0; left -= parts.at(-1).length) {
      parts.push(await some(left));
    }
    return Buffer.concat(parts);
  }
  return { some, exactly, filled, rest: () => held };
}

const integer = async (input) =>
  Number((await input.exactly(8)).readBigInt64LE());

async function expandSparse(input, unpacked) {
  const total = await integer(input);
  let position = 0;
  for (let offset = await integer(input); offset !== -1;) {
    const length = await integer(input);
    if (offset < position || length < 0 || offset + length > total) {
      throw new Error("The snapshot file holds an extent outside its size.");
    }
    unpacked.zeros(offset - position);
    for (let left = length; left > 0;) {
      const part = await input.some(left);
      unpacked.add(part);
      left -= part.length;
    }
    position = offset + length;
    offset = await integer(input);
  }
  if (await input.filled()) {
    throw new Error("The snapshot file holds bytes after its end mark.");
  }
  unpacked.zeros(total - position);
}

async function unpack(source, unpacked) {
  const input = reader(source);
  const head = [];
  let held = 0;
  while (held < headerBytes && (await input.filled())) {
    head.push(await input.some(headerBytes - held));
    held += head.at(-1).length;
  }
  const header = Buffer.concat(head);
  const sparse =
    header.length === headerBytes &&
    header.toString("latin1", 0, magic.length) === magic;
  if (sparse && header.readUInt32LE(magic.length) !== sparseVersion) {
    throw new Error(
      `The snapshot file has the sparse format version ${header.readUInt32LE(magic.length)}. This Job reads version ${sparseVersion}.`,
    );
  }
  async function* packed() {
    if (!sparse) yield header;
    while (await input.filled()) yield input.some(Infinity);
  }
  const plain = pipeline(
    Readable.from(packed()),
    createZstdDecompress(),
    () => {},
  );
  if (sparse) {
    await expandSparse(reader(plain), unpacked);
    return;
  }
  for await (const part of plain) unpacked.add(part);
}

export async function packedDigest(chunks) {
  const packed = meter();
  for await (const chunk of chunks) packed.add(chunk);
  return packed.done();
}

export async function digests(name, chunks) {
  try {
    return await bothDigests(name, chunks);
  } catch (error) {
    throw new Error(
      `Cannot read or unpack the snapshot file ${name}: ${error.message.replace(/\.?$/, ".")} Run the Job again. If the cause repeats, ask agent-runtime.`,
      { cause: error },
    );
  }
}

async function bothDigests(name, chunks) {
  const packed = meter();
  async function* counted() {
    for await (const chunk of chunks) {
      packed.add(chunk);
      yield chunk;
    }
  }
  const unpacked = meter();
  if (name === manifest) {
    for await (const chunk of counted()) unpacked.add(chunk);
  } else {
    await unpack(counted(), unpacked);
  }
  const content = unpacked.done();
  return {
    ...packed.done(),
    contentSize: content.size,
    contentSha256: content.sha256,
  };
}
