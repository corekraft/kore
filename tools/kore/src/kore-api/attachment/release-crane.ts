import { gunzipSync } from "node:zlib";
import type { Runner } from "../../runtime/index.js";
import type { ReleaseFileReader } from "./release-file.js";

const BLOCK = 512;
const REGULAR_FILE_TYPES = new Set([0x30, 0x00]);
const GNU_LONG_NAME = 0x4c;
const PAX_HEADER = 0x78;
const PAX_GLOBAL_HEADER = 0x67;

export function craneReleaseFileReader(
  runner: Runner,
  repository: string,
): ReleaseFileReader {
  return {
    async read(digest, path) {
      const reference = `${repository}@${digest}`;
      for (const layer of await layerDigestsOf(runner, reference)) {
        const bytes = await layerBytesOf(runner, repository, digest, layer);
        const text = fileInLayer(bytes, path, `${repository}@${layer}`);
        if (text !== undefined) {
          return text;
        }
      }
      return undefined;
    },
  };
}

async function layerDigestsOf(
  runner: Runner,
  reference: string,
): Promise<string[]> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run("crane", ["manifest", reference]));
  } catch (error) {
    throw new Error(
      `crane could not read the manifest of ${reference}. Run crane manifest ${reference} on this host to see the registry error, then run the command again.`,
      { cause: error },
    );
  }
  const layers = parsedLayers(stdout);
  if (layers === undefined) {
    throw new Error(
      `The manifest of ${reference} lists no layers. Run crane manifest ${reference} on this host and check that it prints an image manifest, then run the command again.`,
    );
  }
  return layers;
}

function parsedLayers(stdout: string): string[] | undefined {
  let manifest: unknown;
  try {
    manifest = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof manifest !== "object" || manifest === null) {
    return undefined;
  }
  if (!("layers" in manifest) || !Array.isArray(manifest.layers)) {
    return undefined;
  }
  const digests = manifest.layers.map((layer: unknown) =>
    typeof layer === "object" &&
    layer !== null &&
    "digest" in layer &&
    typeof layer.digest === "string"
      ? layer.digest
      : undefined,
  );
  return digests.every((digest) => digest !== undefined) ? digests : undefined;
}

async function layerBytesOf(
  runner: Runner,
  repository: string,
  digest: string,
  layer: string,
): Promise<Buffer> {
  const reference = `${repository}@${layer}`;
  try {
    const { stdout } = await runner.run("bash", [
      "-c",
      'set -o pipefail; crane blob "$0" | base64 -w0',
      reference,
    ]);
    return Buffer.from(stdout, "base64");
  } catch (error) {
    throw new Error(
      `crane could not read layer ${layer} of ${repository}@${digest}. Run crane blob ${reference} on this host to see the registry error, then run the command again.`,
      { cause: error },
    );
  }
}

function fileInLayer(
  bytes: Buffer,
  path: string,
  layer: string,
): string | undefined {
  try {
    return fileInTar(gunzipSync(bytes), path);
  } catch (error) {
    throw new Error(
      `${layer} is not a gzip tar stream. Rebuild the release and run the command again.`,
      { cause: error },
    );
  }
}

type TarEntry = {
  header: Buffer;
  type: number;
  content: Buffer;
  end: number;
};

function fileInTar(tar: Buffer, path: string): string | undefined {
  let next: { name?: string | undefined } = {};
  for (let offset = 0; offset < tar.length;) {
    const entry = entryAt(tar, offset);
    if (entry === undefined) {
      return undefined;
    }
    offset = entry.end;
    if (entry.type === GNU_LONG_NAME) {
      next.name = nulTerminated(entry.content);
      continue;
    }
    if (entry.type === PAX_HEADER) {
      next.name = paxPathOf(entry.content) ?? next.name;
      continue;
    }
    if (entry.type === PAX_GLOBAL_HEADER) {
      continue;
    }
    const name = next.name ?? entryNameOf(entry.header);
    next = {};
    if (
      REGULAR_FILE_TYPES.has(entry.type) &&
      withoutLeadingDot(name) === withoutLeadingDot(path)
    ) {
      return entry.content.toString("utf8");
    }
  }
  return undefined;
}

function entryAt(tar: Buffer, offset: number): TarEntry | undefined {
  const header = tar.subarray(offset, offset + BLOCK);
  if (header.length < BLOCK) {
    throw new Error("the tar stream ends inside a header");
  }
  if (header.every((byte) => byte === 0)) {
    return undefined;
  }
  const size = octalOf(header.subarray(124, 136));
  const start = offset + BLOCK;
  const content = tar.subarray(start, start + size);
  if (content.length < size) {
    throw new Error("the tar stream ends inside an entry");
  }
  return {
    header,
    type: header.readUInt8(156),
    content,
    end: start + Math.ceil(size / BLOCK) * BLOCK,
  };
}

function entryNameOf(header: Buffer): string {
  const name = nulTerminated(header.subarray(0, 100));
  const isPosixUstar =
    header.subarray(257, 263).toString("latin1") === "ustar\0";
  if (!isPosixUstar) {
    return name;
  }
  const prefix = nulTerminated(header.subarray(345, 500));
  return prefix === "" ? name : `${prefix}/${name}`;
}

function paxPathOf(content: Buffer): string | undefined {
  let path: string | undefined;
  let at = 0;
  while (at < content.length) {
    const space = content.indexOf(0x20, at);
    const length = Number(content.subarray(at, space).toString("latin1"));
    if (space < 0 || !Number.isInteger(length) || length <= 0) {
      throw new Error("a PAX header record has no valid length");
    }
    const record = content.subarray(space + 1, at + length).toString("utf8");
    if (record.startsWith("path=")) {
      path = record.slice("path=".length).replace(/\n$/, "");
    }
    at += length;
  }
  return path;
}

function octalOf(field: Buffer): number {
  const digits = field.toString("latin1").replace(/[\0 ]/g, "");
  if (digits === "") {
    return 0;
  }
  if (!/^[0-7]+$/.test(digits)) {
    throw new Error("a tar header has a size that is not octal");
  }
  return Number.parseInt(digits, 8);
}

function nulTerminated(bytes: Buffer): string {
  const end = bytes.indexOf(0);
  return bytes.subarray(0, end < 0 ? bytes.length : end).toString("utf8");
}

function withoutLeadingDot(name: string): string {
  return name.replace(/^(\.\/|\/)+/, "");
}
