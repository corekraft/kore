#!/usr/bin/env python3
import datetime
import hashlib
import hmac
import os
import struct
import subprocess
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

SPARSE_MAGIC = b"ATESPRSE"
SPARSE_VERSION = 2
END_OFFSET = -1
REGION = "us-east-1"
S3_NAMESPACE = "{http://s3.amazonaws.com/doc/2006-03-01/}"


def sign(key, message):
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


def signed_get(endpoint, path, query, access, secret):
    host = urllib.parse.urlsplit(endpoint).netloc
    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(b"").hexdigest()
    canonical_query = "&".join(
        f"{urllib.parse.quote(k, safe='-_.~')}={urllib.parse.quote(v, safe='-_.~')}"
        for k, v in sorted(query.items())
    )
    headers = {"host": host, "x-amz-content-sha256": payload_hash, "x-amz-date": amz_date}
    signed_headers = ";".join(sorted(headers))
    canonical_headers = "".join(f"{k}:{headers[k]}\n" for k in sorted(headers))
    canonical_request = "\n".join(
        ["GET", path, canonical_query, canonical_headers, signed_headers, payload_hash]
    )
    scope = f"{date}/{REGION}/s3/aws4_request"
    to_sign = "\n".join(
        ["AWS4-HMAC-SHA256", amz_date, scope, hashlib.sha256(canonical_request.encode()).hexdigest()]
    )
    key = sign(("AWS4" + secret).encode(), date)
    for part in (REGION, "s3", "aws4_request"):
        key = sign(key, part)
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    authorization = (
        f"AWS4-HMAC-SHA256 Credential={access}/{scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    url = endpoint.rstrip("/") + path + ("?" + canonical_query if canonical_query else "")
    request = urllib.request.Request(
        url,
        headers={
            "x-amz-date": amz_date,
            "x-amz-content-sha256": payload_hash,
            "Authorization": authorization,
        },
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def list_keys(endpoint, bucket, prefix, access, secret):
    keys = []
    token = None
    while True:
        query = {"list-type": "2", "prefix": prefix}
        if token:
            query["continuation-token"] = token
        root = ET.fromstring(signed_get(endpoint, "/" + bucket, query, access, secret))
        keys.extend(node.text for node in root.iter(S3_NAMESPACE + "Key"))
        truncated = root.findtext(S3_NAMESPACE + "IsTruncated") == "true"
        if not truncated:
            return keys
        token = root.findtext(S3_NAMESPACE + "NextContinuationToken")


def zstd_decode(data):
    done = subprocess.run(["zstd", "-dc"], input=data, capture_output=True, check=False)
    if done.returncode != 0:
        raise ValueError("the bytes are not a zstd stream")
    return done.stdout


def sparse_payload(stream):
    logical = struct.unpack_from("<q", stream, 0)[0]
    position = 8
    extents = []
    while True:
        offset = struct.unpack_from("<q", stream, position)[0]
        position += 8
        if offset == END_OFFSET:
            break
        length = struct.unpack_from("<q", stream, position)[0]
        position += 8
        if length < 0 or position + length > len(stream):
            raise ValueError("an extent runs past the end of the stream")
        extents.append(stream[position:position + length])
        position += length
    if position != len(stream):
        raise ValueError("bytes follow the end sentinel")
    return b"".join(extents), f"sparse v{SPARSE_VERSION} logical={logical} extents={len(extents)}"


def decode(data):
    if data[:8] == SPARSE_MAGIC:
        version = struct.unpack_from("<I", data, 8)[0]
        if version != SPARSE_VERSION:
            raise ValueError(f"the sparse format version {version} is not version {SPARSE_VERSION}")
        return sparse_payload(zstd_decode(data[12:]))
    return zstd_decode(data), "zstd"


def main(argv):
    endpoint, bucket, prefix = argv[0], argv[1], argv[2]
    access = os.environ["SNAPSHOT_SCAN_ACCESS_KEY"]
    secret = os.environ["SNAPSHOT_SCAN_SECRET_KEY"]
    marker = os.environ["SNAPSHOT_SCAN_MARKER"].encode()
    value = os.environ["SNAPSHOT_SCAN_VALUE"].encode()
    keys = list_keys(endpoint, bucket, prefix, access, secret)
    objects = readable = marker_objects = value_objects = 0
    marker_keys = []
    for key in keys:
        objects += 1
        data = signed_get(endpoint, "/" + bucket + "/" + urllib.parse.quote(key, safe="/~"), {}, access, secret)
        try:
            if key.endswith(".json"):
                payload, format_name = data, "plain json"
            else:
                payload, format_name = decode(data)
        except (ValueError, struct.error) as failure:
            print(f"object {key} unreadable: {failure}")
            continue
        readable += 1
        found_marker = marker in payload
        found_value = value in payload
        marker_objects += found_marker
        value_objects += found_value
        if found_marker:
            marker_keys.append(key)
        print(
            f"object {key} format={format_name} decoded={len(payload)} "
            f"marker={'yes' if found_marker else 'no'} value={'yes' if found_value else 'no'}"
        )
    print(
        f"summary prefix={prefix} objects={objects} readable={readable} "
        f"marker_objects={marker_objects} value_objects={value_objects}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
