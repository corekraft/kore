import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { expect, test, vi } from "vitest";
import { secretsListener } from "./secrets-server.js";
import {
  fakeOpenBao,
  optionsWith,
  path,
  value,
  writerToken,
} from "./secrets-server-support.js";

function listenerRequest(
  method: string,
  url: string,
  chunks: Buffer[],
  token?: string,
  ifMatch?: string,
) {
  const headers = {
    ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    ...(ifMatch === undefined ? {} : { "if-match": ifMatch }),
  };
  return Object.assign(Readable.from(chunks), {
    method,
    url,
    headers,
  }) as unknown as IncomingMessage;
}

function listenerResponse() {
  return { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
}

test("the listener reads the body, answers the write, and holds no value in its answer", async () => {
  const transport = fakeOpenBao();
  const res = listenerResponse();
  await secretsListener(optionsWith(transport))(
    listenerRequest(
      "PUT",
      path,
      [Buffer.from(JSON.stringify({ value }))],
      writerToken,
    ),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(200);
  expect(res.setHeader).toHaveBeenCalledWith(
    "Content-Type",
    "application/json",
  );
  expect(String(res.end.mock.calls[0]![0])).not.toContain(value);
});

test("the listener passes the If-Match header of a delete on to the handler", async () => {
  const res = listenerResponse();
  await secretsListener(optionsWith(fakeOpenBao()))(
    listenerRequest("DELETE", path, [], writerToken, "3"),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).not.toBe(428);
});

test("the listener answers 413 for a body over the size limit, before any login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const res = listenerResponse();
  await secretsListener(optionsWith(transport))(
    listenerRequest("PUT", path, [Buffer.alloc(4096, "x")], writerToken),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(413);
  expect(transport).not.toHaveBeenCalled();
});

test("answers 500 when something fails inside the server, and logs only the kind of the failure", async () => {
  const transport = fakeOpenBao();
  const log = vi.fn();
  const broken = optionsWith(transport, {
    log,
    verifier: {
      verify: async () => {
        throw new Error(`the verifier broke on ${value}`);
      },
    },
  });
  const res = listenerResponse();
  await secretsListener(broken)(
    listenerRequest(
      "PUT",
      path,
      [Buffer.from(JSON.stringify({ value }))],
      writerToken,
    ),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(500);
  expect(String(res.end.mock.calls[0]![0])).not.toContain(value);
  expect(log).toHaveBeenCalledWith(expect.stringContaining("Error"));
  for (const [line] of log.mock.calls) {
    expect(String(line)).not.toContain(value);
  }
});
