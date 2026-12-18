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
const listPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`;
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
      listPath,
      expect.objectContaining({
        metadata: { name, namespace },
        spec: { clusters: ["auth-cluster"] },
      }),
    );
  });

  test("refuses a name another request holds, and says it touches nothing", async () => {
    const request = answering(json(409, { message: "already exists" }));

    await expect(createRequest(optionsWith(request))).rejects.toThrow(
      "another request holds the name: this client touches nothing",
    );
  });

  test.each([
    { label: "answers 500", request: answering(json(500, {})) },
    {
      label: "rejects",
      request: rejecting(new Error("socket reset")),
    },
  ])(
    "names the request may exist and the kubectl delete line when the create $label",
    async ({ request }) => {
      await expect(createRequest(optionsWith(request))).rejects.toThrow(
        `the request may exist: delete it with ${deleteLine}`,
      );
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

  test.each([
    { label: "answers 500", request: answering(json(500, {})) },
    { label: "rejects", request: rejecting(new Error("socket reset")) },
  ])(
    "returns a failure, so the wait can retry, when the read $label",
    async ({ request }) => {
      expect(await readRequest(optionsWith(request))).toHaveProperty("failure");
    },
  );

  test("throws on a 404, so the wait ends at once", async () => {
    await expect(
      readRequest(optionsWith(answering(json(404, { message: "gone" })))),
    ).rejects.toThrow("HTTP 404");
  });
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
});
