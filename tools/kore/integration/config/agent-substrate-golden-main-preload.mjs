import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { zstdCompressSync } from "node:zlib";

const read = fs.readFileSync;
fs.readFileSync = (path, ...rest) =>
  String(path).startsWith("/var/run/secrets/")
    ? "a made-up token"
    : read(path, ...rest);
syncBuiltinESMExports();

const { MADE_UP_TAG: tag, MADE_UP_PAGES: pages = "made-up pages" } =
  process.env;
const files = {
  "manifest.json": Buffer.from("{}"),
  "pages.img.zstd": zstdCompressSync(Buffer.from(pages)),
};

globalThis.fetch = async (target) => {
  const url = new URL(target);
  if (url.searchParams.has("list-type")) {
    const keys = Object.keys(files).map(
      (name) =>
        `<Contents><Key>atespaces/agent-runtime/tags/${tag}/${name}</Key></Contents>`,
    );
    return new Response(
      `<ListBucketResult>${keys.join("")}</ListBucketResult>`,
    );
  }
  if (url.host === "10.43.7.7:8333") {
    return new Response(files[url.pathname.split("/").at(-1)]);
  }
  const data = { "digests.json": process.env.MADE_UP_RECORD };
  const status = Number(process.env.MADE_UP_STATUS ?? 200);
  return new Response(JSON.stringify({ data }), { status });
};
