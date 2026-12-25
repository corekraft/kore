import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
const load = async (name: string) =>
  import(pathToFileURL(join(await findRoot(), scripts, name)).href);

const example = {
  key: ["AKIAIOSF", "ODNN7EXAMPLE"].join(""),
  secret: ["wJalrXUtnFEMI/K7MDENG", "bPxRfiCYEXAMPLEKEY"].join("/"),
  region: "us-east-1",
  time: new Date("2013-05-24T00:00:00Z"),
};

test.each([
  [
    "a read of a range of an object",
    "https://examplebucket.s3.amazonaws.com/test.txt",
    { range: "bytes=0-9" },
    "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
  ],
  [
    "a list with a prefix",
    "https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J",
    {},
    "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
  ],
])(
  "signs %s as the published example of AWS does",
  async (_, url, headers, signature) => {
    const { signed } = await load("store.mjs");
    const sent = signed({ ...example, url: new URL(url), headers });
    expect(sent.authorization).toContain(`Signature=${signature}`);
  },
);

const page = (keys: string[], next?: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>ate-golden</Name>${keys
    .map((key) => `<Contents><Key>${key}</Key><Size>1</Size></Contents>`)
    .join("")}<IsTruncated>${next !== undefined}</IsTruncated>${
    next === undefined
      ? ""
      : `<NextContinuationToken>${next}</NextContinuationToken>`
  }</ListBucketResult>`;

async function store(...answers: Response[]) {
  const { openStore } = await load("store.mjs");
  const asked: string[] = [];
  const opened = openStore({
    ...example,
    endpoint: "http://store.test:8333",
    bucket: "ate-golden",
    now: () => example.time,
    fetch: async (url: URL) => {
      asked.push(url.href);
      return answers.shift()!;
    },
  });
  return { opened, asked };
}

test("lists each object under a prefix through each page of the answer", async () => {
  const { opened, asked } = await store(
    new Response(page(["a/one", "a/two&amp;three"], "t+1/=")),
    new Response(page(["a/four"])),
  );
  expect(await opened.list("a/")).toEqual(["a/one", "a/two&three", "a/four"]);
  expect(asked).toEqual([
    "http://store.test:8333/ate-golden?list-type=2&prefix=a%2F",
    "http://store.test:8333/ate-golden?continuation-token=t%2B1%2F%3D&list-type=2&prefix=a%2F",
  ]);
});

test("reads the bytes of one object", async () => {
  const { opened, asked } = await store(new Response("snapshot bytes"));
  const parts: Uint8Array[] = [];
  for await (const part of opened.read("atespaces/a/tags/t/pages (1).zstd")) {
    parts.push(part);
  }
  expect(Buffer.concat(parts).toString()).toBe("snapshot bytes");
  expect(asked).toEqual([
    "http://store.test:8333/ate-golden/atespaces/a/tags/t/pages%20%281%29.zstd",
  ]);
});

test("names the answer of the store and no key when it refuses", async () => {
  const { opened } = await store(
    new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }),
  );
  const refusal = await opened
    .list("a/")
    .catch((error: Error) => error.message);
  expect(refusal).toContain(
    "The store answered 403 AccessDenied to the list of s3://ate-golden/a/.",
  );
  expect(refusal).not.toContain(example.secret);
  expect(refusal).not.toContain(example.key);
});

const rights =
  "Check that the Secret holds the reader keys and that the reader identity has Read and List on the golden snapshots. Then run the Job again.";
const ready =
  "Check that the pod of ate-golden-store is ready and that its bucket exists. Then run the Job again.";

test.each([
  [401, "Unauthorized", rights, ready],
  [403, "AccessDenied", rights, ready],
  [404, "NoSuchBucket", ready, rights],
  [500, "InternalError", ready, rights],
  [503, "SlowDown", ready, rights],
])("after a %i %s says only what helps", async (status, code, said, unsaid) => {
  const { opened } = await store(
    new Response(`<Error><Code>${code}</Code></Error>`, { status }),
  );
  const refusal = await opened
    .list("a/")
    .catch((error: Error) => error.message);
  expect(refusal).toContain(said);
  expect(refusal).not.toContain(unsaid);
});
