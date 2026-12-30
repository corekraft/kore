import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { snapshotOf } from "../../src/testing/index.js";

const run = promisify(execFile);
const image = "kore-backup:openbao-smoke";
const sealKeyId = "kore-smoke-static-seal-1";
const clientToken = ["smoke", "client", "token"].join("-");
const jwt = ["smoke", "jwt", "signature"].join(".");
const recipients = [
  "age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p",
  "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx",
];

type Reply = [status: number, body: Buffer | string, type: string];

interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: Buffer;
}

interface Fake {
  port: number;
  seen: Seen[];
  server: Server;
}

const json = (value: unknown): Reply => [
  200,
  JSON.stringify(value),
  "application/json",
];

async function fake(answer: (seen: Seen) => Reply): Promise<Fake> {
  const seen: Seen[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const record = {
        method: request.method ?? "",
        path: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks),
      };
      seen.push(record);
      const [status, body, type] = answer(record);
      response.writeHead(status, { "content-type": type });
      response.end(body);
    });
  });
  await new Promise<void>((listening) =>
    server.listen(0, "127.0.0.1", listening),
  );
  return { port: (server.address() as AddressInfo).port, seen, server };
}

function openbaoAnswer({ method, path, headers }: Seen): Reply {
  if (method === "POST" && path === "/v1/auth/kubernetes/login") {
    return json({ auth: { client_token: clientToken } });
  }
  if (
    method === "GET" &&
    path === "/v1/sys/storage/raft/snapshot" &&
    headers["x-vault-token"] === clientToken
  ) {
    return [200, snapshotOf(), "application/octet-stream"];
  }
  if (method === "GET" && path === "/v1/sys/seal-status") {
    return json({ version: "2.7.3" });
  }
  return [404, "{}", "application/json"];
}

function imageArgs(tokenFile: string, openbao: Fake, target: Fake): string[] {
  const environment = {
    KORE_OPENBAO_ADDR: `http://127.0.0.1:${openbao.port}`,
    KORE_OPENBAO_TOKEN_PATH: tokenFile,
    KORE_BACKUP_ENDPOINT: `http://127.0.0.1:${target.port}`,
    KORE_BACKUP_BUCKET: "smoke",
    KORE_BACKUP_REGION: "us-east-1",
    KORE_BACKUP_PATH_STYLE: "true",
    KORE_BACKUP_KIND: "interim",
    AWS_ACCESS_KEY_ID: "smoke",
    AWS_SECRET_ACCESS_KEY: "smoke",
  };
  const program = [
    "--mode",
    "openbao-snapshot",
    "--environment",
    "local",
    "--namespace",
    "openbao",
    "--cluster",
    "openbao",
    "--seal-key-id",
    sealKeyId,
    "--openbao-snapshots",
    "on",
    "--recipient",
    recipients[0]!,
    "--recipient",
    recipients[1]!,
  ];
  return [
    "run",
    "--rm",
    "--network",
    "host",
    "--volume",
    `${tokenFile}:${tokenFile}:ro`,
    ...Object.entries(environment).flatMap(([name, value]) => [
      "--env",
      `${name}=${value}`,
    ]),
    image,
    ...program,
  ];
}

async function runSnapshotImage(): Promise<{
  openbao: Fake;
  target: Fake;
  stderr: string;
  status: number;
}> {
  await run(
    "docker",
    [
      "build",
      "--file",
      "images/kore-backup/Dockerfile",
      "--tag",
      image,
      "tools/kore",
    ],
    { cwd: await findRoot(), maxBuffer: 64 * 1024 * 1024 },
  );
  const openbao = await fake(openbaoAnswer);
  const target = await fake(() => [200, "", "text/plain"]);
  const directory = mkdtempSync(join(tmpdir(), "kore-openbao-smoke-"));
  chmodSync(directory, 0o755);
  const tokenFile = join(directory, "token");
  writeFileSync(tokenFile, jwt);
  chmodSync(tokenFile, 0o644);
  try {
    const { stderr } = await run(
      "docker",
      imageArgs(tokenFile, openbao, target),
      {
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    return { openbao, target, stderr, status: 0 };
  } catch (error) {
    const failed = error as { code?: unknown; stderr?: string };
    return {
      openbao,
      target,
      stderr: failed.stderr ?? "",
      status: typeof failed.code === "number" ? failed.code : 1,
    };
  }
}

describe.runIf(process.env["KORE_CHECK_KORE_BACKUP_IMAGE"] === "1")(
  "the kore-backup image runs the openbao-snapshot mode",
  () => {
    let snapshot: Awaited<ReturnType<typeof runSnapshotImage>>;

    beforeAll(async () => {
      snapshot = await runSnapshotImage();
    }, 900_000);

    afterAll(() => {
      snapshot.openbao.server.close();
      snapshot.target.server.close();
    });

    test("the job logs in with the projected token, then reads the snapshot with the token it was given", () => {
      const { seen } = snapshot.openbao;
      const login = seen.find((request) => request.path.endsWith("/login"));
      expect(JSON.parse(login?.body.toString() ?? "{}")).toEqual({
        jwt,
        role: "kore-openbao-snapshot",
      });
      expect(
        seen.some(
          (request) =>
            request.path === "/v1/sys/storage/raft/snapshot" &&
            request.headers["x-vault-token"] === clientToken,
        ),
      ).toBe(true);
    });

    test("the job stores the age-encrypted snapshot, then its manifest, in the fake target", () => {
      const [object, manifest] = snapshot.target.seen;
      assert.ok(object && manifest, snapshot.stderr);
      expect(object.path).toMatch(
        /^\/smoke\/local\/openbao\/openbao\/raft\/.*\.snap\.age$/,
      );
      expect(object.body.toString("utf8")).toMatch(
        /^-----BEGIN AGE ENCRYPTED FILE-----/,
      );
      expect(manifest.path).toMatch(/\.snap\.age\.manifest\.json$/);
      expect(JSON.parse(manifest.body.toString("utf8"))).toMatchObject({
        environment: "local",
        sealKeyId,
      });
    });

    test("the run stops at the freshness record, which needs the cluster's API server, and names that server", () => {
      expect(snapshot.status).not.toBe(0);
      expect(snapshot.stderr).toMatch(/KUBERNETES_SERVICE_HOST is not set/);
    });
  },
);
