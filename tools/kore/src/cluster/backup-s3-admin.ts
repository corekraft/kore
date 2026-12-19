import {
  amzDate,
  authorization as signedAuthorization,
} from "./backup-sigv4.js";
import type { S3Credentials, S3Target } from "./backup-s3.js";
import { sha256 } from "./export-manifest.js";

export interface ObjectAdmin {
  list: (prefix: string) => Promise<string[]>;
  remove: (key: string) => Promise<void>;
}

export interface ObjectReader {
  get: (key: string) => Promise<string>;
}

type Call = (
  method: "GET" | "DELETE",
  path: string,
  query: string,
) => Promise<Response>;

const TIMEOUT_MS = 15 * 60 * 1000;
const DETAIL_CHARS = 300;
const KEY_ELEMENT = /<Key>([^<]*)<\/Key>/g;
const NEXT_TOKEN_ELEMENT =
  /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/;

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalQuery(
  parameters: readonly (readonly [string, string])[],
): string {
  return [...parameters]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${encodeRfc3986(name)}=${encodeRfc3986(value)}`)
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

function keysIn(body: string): string[] {
  return [...body.matchAll(KEY_ELEMENT)].map(([, key]) =>
    unescapeXml(key ?? ""),
  );
}

function nextTokenIn(body: string): string | undefined {
  const match = NEXT_TOKEN_ELEMENT.exec(body);
  return match === null ? undefined : unescapeXml(match[1] ?? "");
}

function listingFix(
  bucket: string,
  prefix: string,
  credential: string,
): string {
  return `check that the ${credential} may list ${bucket}/${prefix} and the endpoint is right`;
}

function environmentPrefix(key: string): string {
  return key.slice(0, key.indexOf("/") + 1);
}

function deleteFix(bucket: string, prefix: string): string {
  return `check that the delete credential may delete objects under ${bucket}/${prefix} and the endpoint is right`;
}

function readFix(bucket: string, prefix: string): string {
  return `check that the read credential may read objects under ${bucket}/${prefix} and the endpoint is right`;
}

export class ObjectDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ObjectDeniedError";
  }
}

const DENIED_STATUSES = [401, 403];

async function failure(
  response: Response,
  bucket: string,
  operation: string,
  fix?: string,
): Promise<Error> {
  const detail = (await response.text()).slice(0, DETAIL_CHARS).trim();
  const suffix = fix === undefined ? "" : `; ${fix}`;
  const message = `${operation} from ${bucket} failed with HTTP ${response.status}: ${detail}${suffix}`;
  return DENIED_STATUSES.includes(response.status)
    ? new ObjectDeniedError(message)
    : new Error(message);
}

function signedCall(
  connection: {
    endpoint: URL;
    host: string;
    target: S3Target;
    credentials: S3Credentials;
  },
  now: () => Date,
  send: typeof fetch,
): Call {
  const { endpoint, host, target, credentials } = connection;
  const emptyDigest = sha256("");
  return async (method, path, query) => {
    const date = amzDate(now());
    const signed: Record<string, string> = {
      "x-amz-content-sha256": emptyDigest,
      "x-amz-date": date,
    };
    if (credentials.sessionToken !== undefined) {
      signed["x-amz-security-token"] = credentials.sessionToken;
    }
    const authorization = signedAuthorization(
      {
        method,
        path,
        query,
        headers: { host, ...signed },
        payloadHash: emptyDigest,
      },
      credentials,
      { region: target.region, service: "s3" },
      date,
    );
    return await send(
      `${endpoint.protocol}//${host}${path}${query === "" ? "" : `?${query}`}`,
      {
        method,
        headers: { ...signed, authorization },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
  };
}

interface ListingTarget {
  bucketPrefix: string;
  bucket: string;
  credential: string;
}

async function listPage(
  call: Call,
  where: ListingTarget,
  prefix: string,
  token: string | undefined,
): Promise<{ keys: string[]; next: string | undefined }> {
  const { bucketPrefix, bucket, credential } = where;
  const parameters: [string, string][] = [
    ["list-type", "2"],
    ["prefix", prefix],
  ];
  if (token !== undefined) {
    parameters.push(["continuation-token", token]);
  }
  const response = await call(
    "GET",
    `${bucketPrefix}/`,
    canonicalQuery(parameters),
  );
  if (!response.ok) {
    throw await failure(
      response,
      bucket,
      `listing ${prefix}`,
      listingFix(bucket, prefix, credential),
    );
  }
  const body = await response.text();
  const keys = keysIn(body);
  if (!/<IsTruncated>true<\/IsTruncated>/.test(body)) {
    return { keys, next: undefined };
  }
  const next = nextTokenIn(body);
  if (next === undefined) {
    throw new Error(
      `the listing of ${prefix} in ${bucket} is truncated but names no continuation token; nothing was deleted; ${listingFix(bucket, prefix, credential)}`,
    );
  }
  return { keys, next };
}

export function s3ObjectAdmin(options: {
  target: S3Target;
  credentials: S3Credentials;
  listCredential?: string;
  now?: () => Date;
  fetch?: typeof fetch;
}): ObjectAdmin & ObjectReader {
  const { target } = options;
  const listCredential = options.listCredential ?? "read credential";
  const endpoint = new URL(target.endpoint);
  const host = target.pathStyle
    ? endpoint.host
    : `${target.bucket}.${endpoint.host}`;
  const bucketPrefix = target.pathStyle ? `/${target.bucket}` : "";
  const call = signedCall(
    { endpoint, host, target, credentials: options.credentials },
    options.now ?? (() => new Date()),
    options.fetch ?? fetch,
  );
  const objectPath = (key: string): string =>
    `${bucketPrefix}/${key.split("/").map(encodeRfc3986).join("/")}`;

  return {
    async get(key) {
      const response = await call("GET", objectPath(key), "");
      if (!response.ok) {
        throw await failure(
          response,
          target.bucket,
          `reading ${key}`,
          readFix(target.bucket, environmentPrefix(key)),
        );
      }
      return await response.text();
    },
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const page = await listPage(
          call,
          { bucketPrefix, bucket: target.bucket, credential: listCredential },
          prefix,
          token,
        );
        keys.push(...page.keys);
        token = page.next;
      } while (token !== undefined);
      return keys;
    },
    async remove(key) {
      const response = await call("DELETE", objectPath(key), "");
      if (response.ok || response.status === 404) {
        return;
      }
      throw await failure(
        response,
        target.bucket,
        `removing ${key}`,
        deleteFix(target.bucket, environmentPrefix(key)),
      );
    },
  };
}
