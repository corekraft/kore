import { Readable } from "node:stream";
import { expect, test, vi } from "vitest";
import {
  openbaoFetchFor,
  OpenBaoCaFileError,
  trustingFetch,
} from "./backup-openbao-tls.js";

const https = vi.hoisted(() => ({ request: vi.fn() }));
const files = vi.hoisted(() => ({ readFileSync: vi.fn() }));

vi.mock("node:https", () => https);
vi.mock("node:fs", () => files);

const CA = "-----BEGIN CERTIFICATE-----\nFAKE\n-----END CERTIFICATE-----\n";
const CA_FILE = "/var/run/secrets/openbao-ca/ca.crt";
const URL = "https://openbao.example:8200/v1/sys/seal-status";

function answerWith(status: number, body: string): void {
  https.request.mockImplementation((_url, _options, callback) => {
    const response = Object.assign(Readable.from([Buffer.from(body)]), {
      statusCode: status,
      complete: true,
    });
    queueMicrotask(() => callback(response));
    return { on: vi.fn(), end: vi.fn() };
  });
}

test("the request trusts the CA file it is given, and never turns the certificate check off", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWith(200, "{}");
  await trustingFetch(CA_FILE)(URL);
  expect(files.readFileSync).toHaveBeenCalledWith(CA_FILE, "utf8");
  expect(https.request).toHaveBeenCalledWith(
    new globalThis.URL(URL),
    expect.objectContaining({ ca: CA, rejectUnauthorized: true }),
    expect.any(Function),
  );
});

function answerWithBrokenBody(make: () => Readable): void {
  https.request.mockImplementation((_url, _options, callback) => {
    const response = Object.assign(make(), {
      statusCode: 200,
      complete: false,
    });
    queueMicrotask(() => callback(response));
    return { on: vi.fn(), end: vi.fn() };
  });
}

test("a connection that breaks in the middle of the body rejects, and never resolves with the cut body", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWithBrokenBody(
    () =>
      new Readable({
        read() {
          this.push(Buffer.from('{"vers'));
          this.destroy(new Error("socket hang up"));
        },
      }),
  );
  await expect(trustingFetch(CA_FILE)(URL)).rejects.toThrow(
    "OpenBao's answer was cut",
  );
});

test("a body that ends before the response is complete rejects, and never resolves with the cut body", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWithBrokenBody(() => Readable.from([Buffer.from('{"vers')]));
  await expect(trustingFetch(CA_FILE)(URL)).rejects.toThrow(
    "OpenBao's answer was cut",
  );
});

test("the response carries the status and the body that OpenBao sent", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWith(200, '{"version":"2.7.3"}');
  const response = await trustingFetch(CA_FILE)(URL);
  expect(response.status).toBe(200);
  await expect(response.text()).resolves.toBe('{"version":"2.7.3"}');
});

test("an https address with no CA file refuses before anything is read, and names the variable", () => {
  expect(() => openbaoFetchFor("https://openbao.example:8200", {})).toThrow(
    "KORE_OPENBAO_CA_FILE is not set: the OpenBao address is https, so set it to the CA file that signs the OpenBao listener certificate, then run the snapshot again; nothing was read",
  );
});

test("an https address is read through the CA file the environment names", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWith(200, "{}");
  const fetch = openbaoFetchFor("https://openbao.example:8200", {
    KORE_OPENBAO_CA_FILE: CA_FILE,
  });
  await fetch?.(URL);
  expect(files.readFileSync).toHaveBeenCalledWith(CA_FILE, "utf8");
  expect(https.request).toHaveBeenCalledWith(
    new globalThis.URL(URL),
    expect.objectContaining({ ca: CA, rejectUnauthorized: true }),
    expect.any(Function),
  );
});

test("a plain http address takes the default transport, with no CA file", () => {
  expect(openbaoFetchFor("http://openbao.example:8200", {})).toBeUndefined();
});

test("a CA file the job cannot read is refused with its own message, naming the file, the variable and the fix, and the job stores nothing", async () => {
  files.readFileSync.mockImplementationOnce(() => {
    throw Object.assign(new Error("ENOENT: no such file or directory"), {
      code: "ENOENT",
    });
  });
  const failure: unknown = await trustingFetch(CA_FILE)(URL).catch(
    (caught: unknown) => caught,
  );
  expect(failure).toBeInstanceOf(OpenBaoCaFileError);
  expect((failure as Error).message).toBe(
    `KORE_OPENBAO_CA_FILE names the CA file ${CA_FILE}, which the job cannot read (ENOENT): mount a readable CA file of the OpenBao listener there, then run the snapshot again; the job stored nothing`,
  );
  expect(https.request).not.toHaveBeenCalled();
});

test("a redirect is refused when the call says redirect error, so the token never follows it", async () => {
  files.readFileSync.mockReturnValue(CA);
  answerWith(307, "");
  await expect(
    trustingFetch(CA_FILE)(URL, { redirect: "error" }),
  ).rejects.toThrow("OpenBao answered with a redirect (HTTP 307)");
});
