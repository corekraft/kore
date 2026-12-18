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

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function answering(response: ApiResponse): ApiRequest {
  return vi.fn<ApiRequest>(async () => response);
}

function rejecting(error: Error): ApiRequest {
  return vi.fn<ApiRequest>(async () => {
    throw error;
  });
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
    clusters: ["auth-cluster"],
    request,
    now: () => 0,
    pause: async () => {},
    print: (line) => {
      printed.push(line);
    },
  };
}

describe("createRequest", () => {
  test("sends one POST to the namespace's list, with the name and the clusters", async () => {
    const request = answering(json(201, {}));

    await createRequest(optionsWith(request));

    expect(request).toHaveBeenCalledWith(
      "POST",
      `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`,
      expect.objectContaining({
        metadata: { name, namespace },
        spec: { clusters: ["auth-cluster"] },
      }),
    );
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
  ])(
    "names the request may exist and the kubectl delete line when the create $label, and sends only the POST",
    async ({ request }) => {
      await expect(createRequest(optionsWith(request))).rejects.toThrow(
        `the request may exist: delete it with ${deleteLine}`,
      );
      expect(methodsOf(request)).toEqual(["POST"]);
    },
  );

  test.each([
    {
      status: 400,
      fix: "The API server did not answer as expected: retry the pass; the request stays unserved until it answers.",
    },
    {
      status: 403,
      fix: "The watcher's service account lacks this right: add it to the ClusterRole or Role that the platform config renders for the backup watcher, then apply that config.",
    },
    {
      status: 422,
      fix: "The API server did not answer as expected: retry the pass; the request stays unserved until it answers.",
    },
  ])(
    "prints the status, the body and the fix for a create refused with $status, and no delete line",
    async ({ status, fix }) => {
      const message = await createRequest(
        optionsWith(answering(json(status, { message: "bad spec" }))),
      ).catch((error: Error) => error.message);

      expect(message).toContain(`HTTP ${status}`);
      expect(message).toContain("bad spec");
      expect(message).toContain(fix);
      expect(message).not.toContain("may exist");
    },
  );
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

  test("prints the kubectl line when the delete answers 500", async () => {
    const printed: string[] = [];

    await deleteRequest(optionsWith(answering(json(500, {})), printed));

    expect(printed.join("\n")).toContain("the API answered 500");
    expect(printed.join("\n")).toContain(deleteLine);
  });

  test("prints the kubectl line and the error when the delete rejects", async () => {
    const printed: string[] = [];

    await deleteRequest(
      optionsWith(rejecting(new Error("socket hang up")), printed),
    );

    expect(printed.join("\n")).toContain("socket hang up");
    expect(printed.join("\n")).toContain(deleteLine);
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
    "throws on a %i read, so the wait ends at once",
    async (status) => {
      await expect(
        readRequest(optionsWith(answering(json(status, { message: "no" })))),
      ).rejects.toThrow(`HTTP ${status}`);
    },
  );
});

describe("statusOf", () => {
  test("reads the phase and the message", () => {
    expect(
      statusOf(
        JSON.stringify({ status: { phase: "Failed", message: "x" } }),
        name,
      ),
    ).toEqual({ phase: "Failed", message: "x" });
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

  test("names the request when the status is not an object", () => {
    expect(() => statusOf(JSON.stringify({ status: 5 }), name)).toThrow(
      "the request release-backup has a status that is not an object",
    );
  });
});
