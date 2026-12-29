import { createHash, createHmac } from "node:crypto";

const algorithm = "AWS4-HMAC-SHA256";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

const encode = (text) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const path = (key) => key.split("/").map(encode).join("/");

const query = (params) =>
  Object.keys(params)
    .sort()
    .map((name) => `${encode(name)}=${encode(params[name])}`)
    .join("&");

export function signed({ url, headers = {}, key, secret, region, time }) {
  const date = time.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = `${date.slice(0, 8)}/${region}/s3/aws4_request`;
  const all = {
    ...headers,
    host: url.host,
    "x-amz-content-sha256": sha256(""),
    "x-amz-date": date,
  };
  const names = Object.keys(all).sort();
  const request = [
    "GET",
    url.pathname,
    url.search.slice(1),
    ...names.map((name) => `${name}:${all[name]}`),
    "",
    names.join(";"),
    sha256(""),
  ].join("\n");
  const signing = [date.slice(0, 8), region, "s3", "aws4_request"].reduce(
    hmac,
    `AWS4${secret}`,
  );
  const signature = hmac(
    signing,
    [algorithm, date, scope, sha256(request)].join("\n"),
  ).toString("hex");
  return {
    ...all,
    authorization: `${algorithm} Credential=${key}/${scope},SignedHeaders=${names.join(";")},Signature=${signature}`,
  };
}

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const values = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((match) =>
    match[1].replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => entities[name]),
  );

export function openStore({
  endpoint,
  region,
  bucket,
  key,
  secret,
  fetch,
  now,
}) {
  async function get(target, what) {
    const url = new URL(target, endpoint);
    const headers = signed({ url, key, secret, region, time: now() });
    delete headers.host;
    const response = await fetch(url, { headers });
    if (!response.ok) {
      const [code] = values(await response.text(), "Code");
      const advice = [401, 403].includes(response.status)
        ? "Check that the Secret holds the reader keys and that the reader identity has Read and List on the golden snapshots. Then run the Job again."
        : "Check that the pod of ate-golden-store is ready and that its bucket exists. Then run the Job again.";
      throw new Error(
        `The store answered ${response.status}${code ? ` ${code}` : ""} to ${what}. ${advice}`,
      );
    }
    return response;
  }
  return {
    bucket,
    async list(prefix) {
      const keys = [];
      let token;
      do {
        const params = {
          "list-type": "2",
          prefix,
          ...(token && { "continuation-token": token }),
        };
        const response = await get(
          `/${bucket}?${query(params)}`,
          `the list of s3://${bucket}/${prefix}`,
        );
        const xml = await response.text();
        keys.push(...values(xml, "Key"));
        [token] = values(xml, "NextContinuationToken");
      } while (token);
      return keys;
    },
    async *read(object) {
      const response = await get(
        `/${bucket}/${path(object)}`,
        `the read of s3://${bucket}/${object}`,
      );
      yield* response.body;
    },
  };
}
