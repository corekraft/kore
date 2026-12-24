import {
  amzDate,
  authorization as signedAuthorization,
  type SigV4Credentials,
} from "./backup-sigv4.js";
import { sha256 } from "./export-manifest.js";

export interface S3Target {
  endpoint: string;
  bucket: string;
  region: string;
  pathStyle: boolean;
}

export interface S3Credentials extends SigV4Credentials {
  sessionToken?: string;
}

export interface StoredObject {
  key: string;
  bytes: number;
}

export interface ObjectStore {
  put: (
    key: string,
    body: Buffer<ArrayBuffer>,
    contentType: string,
  ) => Promise<void>;
  list: (prefix: string) => Promise<StoredObject[]>;
}

export class ObjectExistsError extends Error {
  constructor(key: string, bucket: string) {
    super(
      `${key} already exists in ${bucket}; a backup never overwrites an object, so this run is refused`,
    );
    this.name = "ObjectExistsError";
  }
}

const TIMEOUT_MS = 15 * 60 * 1000;
const DETAIL_CHARS = 300;
const LIST_ENTRY = /<Contents>([\s\S]*?)<\/Contents>/g;
const LIST_KEY = /<Key>([^<]*)<\/Key>/;
const LIST_SIZE = /<Size>(\d+)<\/Size>/;
const NEXT_TOKEN = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/;
const LIST_RESULT = /<ListBucketResult[\s>]/;
const LIST_TRUNCATED = /<IsTruncated>(true|false)<\/IsTruncated>/;

function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalQuery(parameters: [string, string][]): string {
  return [...parameters]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${encodeSegment(name)}=${encodeSegment(value)}`)
    .join("&");
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

interface Connection {
  endpoint: URL;
  host: string;
  bucketPrefix: string;
  target: S3Target;
  credentials: S3Credentials;
  now: () => Date;
  send: typeof fetch;
}

function endpointFix(bucket: string): string {
  return `check that the endpoint is an S3 ListObjectsV2 API for ${bucket}`;
}

function assertListing(body: string, prefix: string, bucket: string): void {
  if (LIST_RESULT.test(body) && LIST_TRUNCATED.test(body)) {
    return;
  }
  throw new Error(
    `the reply for ${prefix} in ${bucket} is not a listing, so the count would be partial; ${endpointFix(bucket)}`,
  );
}

function objectsIn(
  body: string,
  prefix: string,
  bucket: string,
): StoredObject[] {
  return [...body.matchAll(LIST_ENTRY)].map(([, entry]) => {
    const key = LIST_KEY.exec(entry ?? "")?.[1];
    const size = LIST_SIZE.exec(entry ?? "")?.[1];
    if (key === undefined || size === undefined) {
      throw new Error(
        `the listing of ${prefix} in ${bucket} names an object with no key or no size; the count would be partial; ${endpointFix(bucket)}`,
      );
    }
    return { key: unescapeXml(key), bytes: Number(size) };
  });
}

async function listPage(
  connection: Connection,
  prefix: string,
  token: string | undefined,
): Promise<{ objects: StoredObject[]; next: string | undefined }> {
  const { endpoint, host, bucketPrefix, target, credentials } = connection;
  const parameters: [string, string][] = [
    ["list-type", "2"],
    ["prefix", prefix],
  ];
  if (token !== undefined) {
    parameters.push(["continuation-token", token]);
  }
  const query = canonicalQuery(parameters);
  const emptyDigest = sha256("");
  const date = amzDate(connection.now());
  const signed: Record<string, string> = {
    "x-amz-content-sha256": emptyDigest,
    "x-amz-date": date,
  };
  if (credentials.sessionToken !== undefined) {
    signed["x-amz-security-token"] = credentials.sessionToken;
  }
  const authorization = signedAuthorization(
    {
      method: "GET",
      path: `${bucketPrefix}/`,
      query,
      headers: { host, ...signed },
      payloadHash: emptyDigest,
    },
    credentials,
    { region: target.region, service: "s3" },
    date,
  );
  const response = await connection.send(
    `${endpoint.protocol}//${host}${bucketPrefix}/?${query}`,
    {
      method: "GET",
      headers: { ...signed, authorization },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, DETAIL_CHARS).trim();
    throw new Error(
      `listing ${prefix} from ${target.bucket} failed with HTTP ${response.status}: ${detail}; check that the credential may list ${target.bucket} and the endpoint is right`,
    );
  }
  const body = await response.text();
  assertListing(body, prefix, target.bucket);
  const objects = objectsIn(body, prefix, target.bucket);
  if (!/<IsTruncated>true<\/IsTruncated>/.test(body)) {
    return { objects, next: undefined };
  }
  const next = NEXT_TOKEN.exec(body)?.[1];
  if (next === undefined) {
    throw new Error(
      `the listing of ${prefix} in ${target.bucket} is truncated but names no continuation token; the count would be partial; ${endpointFix(target.bucket)}`,
    );
  }
  return { objects, next: unescapeXml(next) };
}

function connectionOf(options: {
  target: S3Target;
  credentials: S3Credentials;
  now?: () => Date;
  fetch?: typeof fetch;
}): Connection {
  const { target } = options;
  const endpoint = new URL(target.endpoint);
  return {
    endpoint,
    host: target.pathStyle
      ? endpoint.host
      : `${target.bucket}.${endpoint.host}`,
    bucketPrefix: target.pathStyle ? `/${target.bucket}` : "",
    target,
    credentials: options.credentials,
    now: options.now ?? (() => new Date()),
    send: options.fetch ?? fetch,
  };
}

export function s3ObjectStore(options: {
  target: S3Target;
  credentials: S3Credentials;
  now?: () => Date;
  fetch?: typeof fetch;
}): ObjectStore {
  const connection = connectionOf(options);
  const { endpoint, host, bucketPrefix, target, credentials, now, send } =
    connection;
  return {
    async put(key, body, contentType) {
      const path = `${bucketPrefix}/${key.split("/").map(encodeSegment).join("/")}`;
      const date = amzDate(now());
      const signed: Record<string, string> = {
        "content-type": contentType,
        "if-none-match": "*",
        "x-amz-content-sha256": sha256(body),
        "x-amz-date": date,
      };
      if (credentials.sessionToken !== undefined) {
        signed["x-amz-security-token"] = credentials.sessionToken;
      }
      const authorization = signedAuthorization(
        {
          method: "PUT",
          path,
          headers: { host, ...signed },
          payloadHash: signed["x-amz-content-sha256"]!,
        },
        credentials,
        { region: target.region, service: "s3" },
        date,
      );
      const response = await send(`${endpoint.protocol}//${host}${path}`, {
        method: "PUT",
        body,
        headers: { ...signed, authorization },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        return;
      }
      if (response.status === 412) {
        throw new ObjectExistsError(key, target.bucket);
      }
      const detail = (await response.text()).slice(0, DETAIL_CHARS).trim();
      throw new Error(
        `storing ${key} in ${target.bucket} failed with HTTP ${response.status}: ${detail}`,
      );
    },
    async list(prefix) {
      const objects: StoredObject[] = [];
      let token: string | undefined;
      do {
        const page = await listPage(connection, prefix, token);
        objects.push(...page.objects);
        token = page.next;
      } while (token !== undefined);
      return objects;
    },
  };
}
