import { describe, expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  createRequest,
  deleteRequest,
  readRequest,
  statusOf,
  type ClientOptions,
} from "./backup-request-main.js";

const namespace = "auth--nonprod";
const name = "release-backup";
const deleteLine = `kubectl delete backuprequest ${name} -n ${namespace}`;
const serverFix =
  "The API server failed: run the hook again after it recovers.";
const identityFix =
  "The release hook's service account was not accepted, or lacks this right: grant it create, get and delete on backuprequests in this namespace through the Role that the release hook uses, then run the release again.";

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function answering(response: ApiResponse): ApiRequest {
  return vi.fn<ApiRequest>(async () => response);
}

function rejecting(error: Error): ApiRequest {
  return vi.fn<ApiRequest>(() => Promise.reject(error));
}

function methodsOf(request: ApiRequest): string[] {
  return vi.mocked(request).mock.calls.map((call) => call[0]);
}

function optionsWith(
  request: ApiRequest,
  printed: string[] = [],
): ClientOptions {
  return {
    namespace,
    name,
    request,
    now: () => 0,
    pause: async () => {},
    print: (line) => printed.push(line),
  };
}

describe("createRequest", () => {
  test("sends one POST to the namespace's list, with the name and an empty spec", async () => {
    const request = answering(json(201, {}));
    await createRequest(optionsWith(request));
    expect(request).toHaveBeenCalledWith(
      "POST",
      `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`,
      expect.objectContaining({
        metadata: { name, namespace },
        spec: {},
      }),
    );
    expect(methodsOf(request)).toEqual(["POST"]);
  });

  test("refuses a name another request holds, sends only the POST, and says it touches nothing", async () => {
    const request = answering(json(409, { message: "already exists" }));
    await expect(createRequest(optionsWith(request))).rejects.toThrow(
      "another request holds the name: this client touches nothing",
    );
    expect(methodsOf(request)).toEqual(["POST"]);
  });

  test.each([
    { label: "answers 500", request: answering(json(500, {})) },
    { label: "rejects", request: rejecting(new Error("socket reset")) },
    { label: "answers 408", request: answering(json(408, {})) },
  ])(
    "names the request may exist and the kubectl delete line when the create $label, and sends only the POST",
    async ({ request }) => {
      await expect(createRequest(optionsWith(request))).rejects.toThrow(
        `the request may exist: delete it with ${deleteLine}`,
      );
      expect(methodsOf(request)).toEqual(["POST"]);
    },
  );

  test("names the API server failure when the create answers 500", async () => {
    const answer = answering(json(500, {}));
    await expect(createRequest(optionsWith(answer))).rejects.toThrow(serverFix);
  });

  const bodyFix =
    "The create body is wrong: check the request name, then run the release again.";
  const namespaceFix =
    "The namespace does not exist: check the namespace the release passes, then run the release again.";
  const rateFix =
    "The API server is limiting requests: wait, then run the hook again.";
  test.each([
    { status: 400, fix: bodyFix },
    { status: 404, fix: namespaceFix },
    { status: 429, fix: rateFix },
    { status: 403, fix: identityFix },
  ])(
    "prints the status, the body and the fix for a create refused with $status, and no delete line",
    async ({ status, fix }) => {
      const request = answering(json(status, { message: "bad spec" }));
      const message = await createRequest(optionsWith(request)).catch(
        (error: Error) => error.message,
      );
      expect(message).toContain(`HTTP ${status}`);
      expect(message).toContain("bad spec");
      expect(message).toContain(fix);
      expect(message).not.toContain("may exist");
      expect(message).not.toContain("kubectl delete");
      expect(message).not.toContain(deleteLine);
      expect(methodsOf(request)).toEqual(["POST"]);
    },
  );
});

test("names the flag to turn on when a create is refused because the definition still requires spec.clusters", async () => {
  const request = answering(
    json(422, { message: "spec.clusters: Required value" }),
  );
  const message = await createRequest(optionsWith(request)).catch(
    (error: unknown) => String(error),
  );
  expect(message).toContain("turn backup-request-hook on in this environment");
});

describe("deleteRequest", () => {
  test.each([200, 404])(
    "prints nothing when the delete answers %i",
    async (status) => {
      const printed: string[] = [];
      await deleteRequest(optionsWith(answering(json(status, {})), printed));
      expect(printed).toEqual([]);
    },
  );

  test.each([
    { status: 401, fix: identityFix },
    { status: 403, fix: identityFix },
    { status: 500, fix: serverFix },
  ])(
    "prints the status, the body and the fix when the delete answers $status",
    async ({ status, fix }) => {
      const printed: string[] = [];
      const request = answering(json(status, { m: "no" }));
      await deleteRequest(optionsWith(request, printed));
      const text = printed.join("\n");
      expect(text).toContain(`the API answered ${status}: {"m":"no"}.`);
      expect(text).toContain(fix);
      expect(text).toContain(deleteLine);
    },
  );

  test("prints the kubectl line and the error when the delete rejects", async () => {
    const printed: string[] = [];
    await deleteRequest(
      optionsWith(rejecting(new Error("socket hang up")), printed),
    );
    expect(printed.join("\n")).toContain("socket hang up");
    expect(printed.join("\n")).toContain(
      `Run this command against the cluster where the hook ran. ${deleteLine}`,
    );
  });
});

describe("readRequest", () => {
  test("returns the answer on a 200", async () => {
    const response = json(200, { status: { phase: "Started" } });
    expect(await readRequest(optionsWith(answering(response)))).toEqual({
      answer: response,
    });
  });

  test.each([408, 429, 500, 503])(
    "returns a failure that keeps the status and the body when a read answers %i",
    async (status) => {
      expect(
        await readRequest(
          optionsWith(answering(json(status, { message: "busy" }))),
        ),
      ).toEqual({ failure: `the API answered ${status}: {"message":"busy"}` });
    },
  );

  test("returns a failure that keeps the error text when the read rejects", async () => {
    expect(
      await readRequest(optionsWith(rejecting(new Error("socket reset")))),
    ).toEqual({ failure: "socket reset" });
  });

  test("returns a 404 read as a failure that the caller can retry, because a request may not be visible just after its create", async () => {
    expect(
      await readRequest(optionsWith(answering(json(404, { message: "gone" })))),
    ).toEqual({ failure: `the API answered 404: {"message":"gone"}` });
  });

  test.each([400, 401, 403])(
    "throws on a %i read and returns no retryable failure",
    async (status) => {
      const result = await readRequest(
        optionsWith(answering(json(status, { message: "no" }))),
      ).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(Error);
      expect(String(result)).toContain(`HTTP ${status}`);
      expect(result).not.toHaveProperty("failure");
    },
  );
});

describe("statusOf", () => {
  test("reads the phase and the message", () => {
    const body = JSON.stringify({ status: { phase: "Failed", message: "x" } });
    expect(statusOf(body, name)).toEqual({ phase: "Failed", message: "x" });
  });

  test("reads no phase from a body with no status", () => {
    expect(statusOf(JSON.stringify({}), name)).toEqual({
      phase: undefined,
      message: undefined,
    });
  });

  test("names the request when the body is not JSON", () => {
    expect(() => statusOf("<html>proxy error</html>", name)).toThrow(
      "the request release-backup answered with text that is not JSON",
    );
  });

  test.each(["null", "5", "[]"])(
    "names the request when the body is %s, which is JSON but not an object",
    (body) => {
      expect(() => statusOf(body, name)).toThrow(
        "the request release-backup answered with a body that is not a JSON object: check that the API server serves the BackupRequest path as a JSON object, then run the release again",
      );
    },
  );

  test.each(['{"status":5}', '{"status":[]}'])(
    "names the request when the body is %s, whose status is not an object",
    (body) => {
      expect(() => statusOf(body, name)).toThrow(
        "the request release-backup has a status that is not an object",
      );
    },
  );
});
