import { gzipSync } from "node:zlib";
import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../../runtime/index.js";
import { craneReleaseFileReader } from "./release-crane.js";

const repository = "registry.example/checkout";
const releaseDigest = `sha256:${"a".repeat(64)}`;
const firstLayer = `sha256:${"1".repeat(64)}`;
const secondLayer = `sha256:${"2".repeat(64)}`;
const flagsText = "flags:\n  - name: checkout\n";

const BLOCK = 512;

function tarEntry(
  name: string,
  data: Buffer | string,
  options: { type?: string; prefix?: string; magic?: string } = {},
): Buffer {
  const content = Buffer.from(data);
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, "latin1");
  header.write(
    `${content.length.toString(8).padStart(11, "0")}\0`,
    124,
    "latin1",
  );
  header.write(options.type ?? "0", 156, "latin1");
  header.write(options.magic ?? "ustar\0", 257, "latin1");
  header.write("00", 263, "latin1");
  header.write(options.prefix ?? "", 345, 155, "utf8");
  const padded = Buffer.alloc(Math.ceil(content.length / BLOCK) * BLOCK);
  content.copy(padded);
  return Buffer.concat([header, padded]);
}

function paxRecord(key: string, value: string): string {
  const rest = ` ${key}=${value}\n`;
  const restLength = Buffer.byteLength(rest);
  let length = restLength;
  while (String(length).length + restLength !== length) {
    length = String(length).length + restLength;
  }
  return `${length}${rest}`;
}

function layerOf(...entries: Buffer[]): Buffer {
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(2 * BLOCK)]));
}

function flagsLayer(): Buffer {
  return layerOf(tarEntry("./flags.yaml", flagsText));
}

function manifestOf(layers: string[]) {
  return {
    schemaVersion: 2,
    config: { digest: `sha256:${"c".repeat(64)}` },
    layers: layers.map((digest) => ({ digest })),
  };
}

function registry(
  manifest: unknown,
  layers: Record<string, Buffer>,
): Runner & { run: ReturnType<typeof vi.fn> } {
  return {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      if (command === "crane" && args[0] === "manifest") {
        return { stdout: JSON.stringify(manifest), stderr: "", code: 0 };
      }
      if (command === "bash") {
        const reference = args[2] ?? "";
        const layer = reference.slice(reference.lastIndexOf("@") + 1);
        const bytes = layers[layer];
        if (bytes === undefined) {
          throw new CommandError("bash", args, {
            stdout: "",
            stderr: "MANIFEST_UNKNOWN: blob unknown",
            code: 1,
          });
        }
        return { stdout: bytes.toString("base64"), stderr: "", code: 0 };
      }
      throw new Error(`unexpected call ${command} ${args.join(" ")}`);
    }),
  };
}

function failingRunner(error: Error): Runner {
  return {
    run: vi.fn(async () => {
      throw error;
    }),
  } satisfies Runner & Record<string, unknown>;
}

test("returns the text of the file from the layer that holds it", async () => {
  const runner = registry(manifestOf([firstLayer, secondLayer]), {
    [firstLayer]: layerOf(tarEntry("etc/motd", "hello\n")),
    [secondLayer]: flagsLayer(),
  });
  const reader = craneReleaseFileReader(runner, repository);
  expect(await reader.read(releaseDigest, "flags.yaml")).toBe(flagsText);
  expect(runner.run).toHaveBeenCalledWith("crane", [
    "manifest",
    `${repository}@${releaseDigest}`,
  ]);
});

test("returns nothing when no layer holds the file", async () => {
  const runner = registry(manifestOf([firstLayer, secondLayer]), {
    [firstLayer]: layerOf(tarEntry("etc/motd", "hello\n")),
    [secondLayer]: layerOf(tarEntry("etc/issue", "welcome\n")),
  });
  const reader = craneReleaseFileReader(runner, repository);
  expect(await reader.read(releaseDigest, "flags.yaml")).toBeUndefined();
});

test("refuses with the digest and the next step when crane cannot read the manifest", async () => {
  const runner = failingRunner(
    new CommandError("crane", ["manifest", `${repository}@${releaseDigest}`], {
      stdout: "",
      stderr: "unauthorized: authentication required",
      code: 1,
    }),
  );
  const reader = craneReleaseFileReader(runner, repository);
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    `${repository}@${releaseDigest}`,
  );
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    "then run the command again",
  );
});

test("refuses with the layer and the next step when crane cannot read a layer", async () => {
  const runner = registry(manifestOf([firstLayer]), {});
  const reader = craneReleaseFileReader(runner, repository);
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    `${repository}@${firstLayer}`,
  );
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    "then run the command again",
  );
});

test("refuses a manifest that lists no layers and names the command to check it", async () => {
  const runner = registry({ schemaVersion: 2, manifests: [] }, {});
  const reader = craneReleaseFileReader(runner, repository);
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    `crane manifest ${repository}@${releaseDigest}`,
  );
});

test("refuses a layer that is not a gzip tar stream", async () => {
  const runner = registry(manifestOf([firstLayer]), {
    [firstLayer]: gzipSync(Buffer.from("not a tar stream")),
  });
  const reader = craneReleaseFileReader(runner, repository);
  await expect(reader.read(releaseDigest, "flags.yaml")).rejects.toThrow(
    `${repository}@${firstLayer} is not a gzip tar stream`,
  );
});

test("reads a file whose path is set by a PAX record", async () => {
  const longPath = `deploy/${"nested/".repeat(12)}flags.yaml`;
  const runner = registry(manifestOf([firstLayer]), {
    [firstLayer]: layerOf(
      tarEntry("PaxHeaders/flags", paxRecord("path", longPath), { type: "x" }),
      tarEntry("flags", flagsText),
    ),
  });
  const reader = craneReleaseFileReader(runner, repository);
  expect(await reader.read(releaseDigest, longPath)).toBe(flagsText);
});

test("reads a file whose name is set by a GNU long-name entry", async () => {
  const longPath = `deploy/${"nested/".repeat(12)}flags.yaml`;
  const runner = registry(manifestOf([firstLayer]), {
    [firstLayer]: layerOf(
      tarEntry("././@LongLink", `${longPath}\0`, {
        type: "L",
        magic: "ustar  \0",
      }),
      tarEntry("flags", flagsText),
    ),
  });
  const reader = craneReleaseFileReader(runner, repository);
  expect(await reader.read(releaseDigest, longPath)).toBe(flagsText);
});

test("reads a file whose path is split across the ustar prefix field", async () => {
  const runner = registry(manifestOf([firstLayer]), {
    [firstLayer]: layerOf(
      tarEntry("flags.yaml", flagsText, { prefix: "deploy/kore" }),
    ),
  });
  const reader = craneReleaseFileReader(runner, repository);
  expect(await reader.read(releaseDigest, "deploy/kore/flags.yaml")).toBe(
    flagsText,
  );
});
