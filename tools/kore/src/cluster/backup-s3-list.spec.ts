import { beforeEach, expect, test, vi } from "vitest";
import { amzDate, authorization } from "./backup-sigv4.js";
import { s3ObjectStore } from "./backup-s3.js";
import { sha256 } from "./export-manifest.js";

vi.mock("./backup-sigv4.js");
vi.mock("./export-manifest.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const CREDENTIALS = { accessKeyId: "AK", secretAccessKey: "SK" };

const pathStyle = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
};

const FIRST_PAGE = `<ListBucketResult>
  <IsTruncated>true</IsTruncated>
  <NextContinuationToken>page-2</NextContinuationToken>
  <Contents><Key>vps/golden-path/a.sql.age</Key><Size>3000000000</Size></Contents>
  <Contents><Key>vps/golden-path/b.sql.age</Key><Size>2500000000</Size></Contents>
</ListBucketResult>`;

const LAST_PAGE = `<ListBucketResult>
  <IsTruncated>false</IsTruncated>
  <Contents><Key>vps/golden-path/c.sql.age</Key><Size>1000</Size></Contents>
</ListBucketResult>`;

beforeEach(() => {
  vi.mocked(amzDate).mockReturnValue("20261123T040506Z");
  vi.mocked(authorization).mockReturnValue("AUTH");
  vi.mocked(sha256).mockReturnValue("digest-of-nothing");
});

test("the listing reads every page of a prefix and gives each object its size in bytes", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(FIRST_PAGE, { status: 200 }))
    .mockResolvedValueOnce(new Response(LAST_PAGE, { status: 200 }));
  const store = s3ObjectStore({
    target: pathStyle,
    credentials: CREDENTIALS,
    now: () => NOW,
    fetch: send,
  });

  const objects = await store.list("vps/golden-path/");

  expect(objects).toEqual([
    { key: "vps/golden-path/a.sql.age", bytes: 3000000000 },
    { key: "vps/golden-path/b.sql.age", bytes: 2500000000 },
    { key: "vps/golden-path/c.sql.age", bytes: 1000 },
  ]);
  expect(send).toHaveBeenCalledTimes(2);
  const second = new URL(send.mock.calls[1]![0] as string);
  expect(second.pathname).toBe("/backups/");
  expect(second.searchParams.get("list-type")).toBe("2");
  expect(second.searchParams.get("prefix")).toBe("vps/golden-path/");
  expect(second.searchParams.get("continuation-token")).toBe("page-2");
});

test("a listing that is refused fails with the status and the credential that must list the bucket", async () => {
  const store = s3ObjectStore({
    target: pathStyle,
    credentials: CREDENTIALS,
    now: () => NOW,
    fetch: vi.fn<typeof fetch>(
      async () => new Response("AccessDenied", { status: 403 }),
    ),
  });

  await expect(store.list("vps/golden-path/")).rejects.toThrow(
    "listing vps/golden-path/ from backups failed with HTTP 403: AccessDenied; check that the credential may list backups and the endpoint is right",
  );
});

test("a truncated listing that names no continuation token fails instead of counting a partial bucket", async () => {
  const store = s3ObjectStore({
    target: pathStyle,
    credentials: CREDENTIALS,
    now: () => NOW,
    fetch: vi.fn<typeof fetch>(
      async () =>
        new Response(
          "<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>",
          { status: 200 },
        ),
    ),
  });

  await expect(store.list("vps/golden-path/")).rejects.toThrow(
    "the listing of vps/golden-path/ in backups is truncated but names no continuation token; the count would be partial; check that the endpoint is an S3 ListObjectsV2 API for backups",
  );
});

test("a reply that is not a listing fails instead of counting as an empty bucket", async () => {
  const store = s3ObjectStore({
    target: pathStyle,
    credentials: CREDENTIALS,
    now: () => NOW,
    fetch: vi.fn<typeof fetch>(
      async () =>
        new Response("<html>the wrong endpoint</html>", { status: 200 }),
    ),
  });

  await expect(store.list("vps/golden-path/")).rejects.toThrow(
    "the reply for vps/golden-path/ in backups is not a listing, so the count would be partial; check that the endpoint is an S3 ListObjectsV2 API for backups",
  );
});

test("an object with no size fails instead of counting as zero bytes", async () => {
  const store = s3ObjectStore({
    target: pathStyle,
    credentials: CREDENTIALS,
    now: () => NOW,
    fetch: vi.fn<typeof fetch>(
      async () =>
        new Response(
          "<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>vps/golden-path/a.sql.age</Key></Contents></ListBucketResult>",
          { status: 200 },
        ),
    ),
  });

  await expect(store.list("vps/golden-path/")).rejects.toThrow(
    "the listing of vps/golden-path/ in backups names an object with no key or no size; the count would be partial; check that the endpoint is an S3 ListObjectsV2 API for backups",
  );
});
