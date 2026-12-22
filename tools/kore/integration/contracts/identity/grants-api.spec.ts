import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import {
  type Answer,
  createGrantsStub,
  type Grant,
  type GrantRequest,
  type WorkerIdentity,
} from "./grants-stub-support.js";

const documentText = await readFile(
  new URL("../../../../../apps/grants/openapi/grants.openapi.json", import.meta.url),
  "utf8",
);
const twelveOperationIds = [
  "createGrantRequest",
  "decideGrantRequest",
  "issueWorkerIdentity",
  "listGrantRequests",
  "listGrants",
  "putApprovalPolicy",
  "readApprovalPolicy",
  "readGrantRequest",
  "readWorkerIdentity",
  "removeGrantRequest",
  "revokeGrant",
  "revokeWorkerIdentity",
];
const vendorNames = ["keycloak", "agentgateway", "istio", "spire", "envoy"];
const fourteenDaysLater = "2026-12-15T09:00:00.000Z";
const justAfterFourteenDays = "2026-12-15T09:00:00.001Z";

type Stub = ReturnType<typeof createGrantsStub>;

function setup(start = "2026-12-01T09:00:00.000Z", approvedNames: Record<string, string[]> = {}) {
  let current = new Date(start);
  const clock = {
    now: () => current,
    moveTo: (next: string) => {
      current = new Date(next);
    },
  };
  return { clock, grants: createGrantsStub({ now: clock.now, approvedNames }) };
}

const workerBody = (sandboxId = "sandbox-1", egress: string[] = ["github-api"]) => ({
  sandboxId,
  suborg: "factory",
  product: "agent-runtime",
  lane: "lane-1",
  idea: "idea-1",
  requestedBy: "lead-a",
  egress,
  secrets: [],
  expiresAt: "2026-12-02T09:00:00.000Z",
});

function operationIdsOf(text: string): string[] {
  const document: { paths: Record<string, Record<string, { operationId: string }>> } = JSON.parse(text);
  return Object.values(document.paths)
    .flatMap((methods) => Object.values(methods).map((operation) => operation.operationId))
    .sort();
}

function okBody<Body>(answer: Answer<Body>): Body {
  if (answer.status >= 400) {
    throw new Error(`Expected a success answer, got ${answer.status}: ${JSON.stringify(answer.body)}`);
  }
  return answer.body as Body;
}

const requestIdOf = (answer: Answer<GrantRequest>): string => okBody(answer).id;

const request = (caller = "agent-a", provider = "github") => ({
  caller,
  provider,
  component: "api",
  scopes: ["repo:read"],
});

async function grantOf(grants: Stub, caller: string): Promise<Grant> {
  const created = okBody(
    await grants.createGrantRequest({ idempotencyKey: `key-${caller}`, body: request(caller) }),
  );
  await grants.decideGrantRequest({
    id: created.id,
    body: { decision: "approve", decidedBy: "approver-b" },
  });
  return okBody(await grants.listGrants({ caller }))[0] as Grant;
}

test("the document holds the twelve operationIds of the three parts", () => {
  expect(operationIdsOf(documentText)).toEqual(twelveOperationIds);
});

test("the stub has one method for each operationId", () => {
  const { grants } = setup();
  expect(Object.keys(grants).sort()).toEqual(operationIdsOf(documentText));
  expect(Object.values(grants).every((method) => typeof method === "function")).toBe(true);
});

test("the document text holds no vendor name", () => {
  const lower = documentText.toLowerCase();
  expect(vendorNames.filter((name) => lower.includes(name))).toEqual([]);
});

test("a worker identity is issued once, and a repeat of the same body answers 200", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", { factory: ["github-api"] });
  const first = await grants.issueWorkerIdentity({ body: workerBody() });
  expect(first).toMatchObject({ status: 201, body: { sandboxId: "sandbox-1", state: "active" } });
  const repeat = await grants.issueWorkerIdentity({ body: workerBody() });
  expect(repeat).toEqual({ status: 200, body: first.body });
});

test("a worker identity that names a grant no approval holds is refused with its grant name", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", {});
  const refused = await grants.issueWorkerIdentity({ body: workerBody("sandbox-2", ["github-api"]) });
  expect(refused).toMatchObject({ status: 422, body: { code: "GRANT_NOT_APPROVED" } });
  expect(JSON.stringify(refused.body)).toContain("github-api");
});

test("a worker identity ends with its sandbox, and the ended sandbox id is not issued again", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", { factory: ["github-api"] });
  const issued = okBody(await grants.issueWorkerIdentity({ body: workerBody() })) as WorkerIdentity;
  expect(await grants.revokeWorkerIdentity({ id: issued.workerIdentityId })).toEqual({ status: 204, body: undefined });
  expect(okBody(await grants.readWorkerIdentity({ id: issued.workerIdentityId }))).toMatchObject({ state: "revoked" });
  expect(await grants.issueWorkerIdentity({ body: workerBody() })).toMatchObject({ status: 409 });
});

test("a worker identity is refused when its expiresAt is more than 24 hours ahead", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", { factory: ["github-api"] });
  const late = await grants.issueWorkerIdentity({ body: { ...workerBody("sandbox-3"), expiresAt: "2026-12-02T09:00:00.001Z" } });
  expect(late).toMatchObject({ status: 400 });
});

test("a name approved only for another suborg is refused with its grant name", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", { other: ["github-api"] });
  const refused = await grants.issueWorkerIdentity({ body: workerBody("sandbox-4") });
  expect(refused).toMatchObject({ status: 422, body: { code: "GRANT_NOT_APPROVED" } });
  expect(JSON.stringify(refused.body)).toContain("github-api");
});

test("a worker identity past its end time reads expired and its sandbox id is not issued again", async () => {
  const { clock, grants } = setup("2026-12-01T09:00:00.000Z", { factory: ["github-api"] });
  const issued = okBody(await grants.issueWorkerIdentity({ body: workerBody("sandbox-5") })) as WorkerIdentity;
  clock.moveTo("2026-12-02T09:00:00.001Z");
  expect(okBody(await grants.readWorkerIdentity({ id: issued.workerIdentityId }))).toMatchObject({ state: "expired" });
  expect(await grants.issueWorkerIdentity({ body: workerBody("sandbox-5") })).toMatchObject({ status: 409 });
});

test("a repeated revoke and a revoke of an unknown id both answer 204 and keep the state", async () => {
  const { grants } = setup("2026-12-01T09:00:00.000Z", { factory: ["github-api"] });
  const issued = okBody(await grants.issueWorkerIdentity({ body: workerBody("sandbox-6") })) as WorkerIdentity;
  expect(await grants.revokeWorkerIdentity({ id: issued.workerIdentityId })).toEqual({ status: 204, body: undefined });
  expect(await grants.revokeWorkerIdentity({ id: issued.workerIdentityId })).toEqual({ status: 204, body: undefined });
  expect(await grants.revokeWorkerIdentity({ id: "worker-unknown" })).toEqual({ status: 204, body: undefined });
  expect(okBody(await grants.readWorkerIdentity({ id: issued.workerIdentityId }))).toMatchObject({ state: "revoked" });
});

test("a new grant request takes the state that the approval policy gives", async () => {
  const { grants } = setup();
  const waiting = await grants.createGrantRequest({ idempotencyKey: "k-1", body: request() });
  expect(waiting).toMatchObject({ status: 201, body: { state: "waiting" } });

  await grants.putApprovalPolicy({
    provider: "github",
    service: "*",
    ifMatch: '"0"',
    body: { policy: "approve" },
  });
  const granted = await grants.createGrantRequest({ idempotencyKey: "k-2", body: request() });
  expect(granted).toMatchObject({ status: 201, body: { state: "granted" } });

  await grants.putApprovalPolicy({
    provider: "github",
    service: "*",
    ifMatch: '"1"',
    body: { policy: "refuse" },
  });
  const refused = await grants.createGrantRequest({ idempotencyKey: "k-3", body: request() });
  expect(refused).toMatchObject({ status: 201, body: { state: "refused" } });
});

test("no policy means the stub holds no approval policy for the provider of the request", async () => {
  const { grants } = setup();
  await grants.putApprovalPolicy({
    provider: "gitlab",
    service: "*",
    ifMatch: '"0"',
    body: { policy: "refuse" },
  });
  const answer = await grants.createGrantRequest({
    idempotencyKey: "k-1",
    body: request("agent-a", "github"),
  });
  expect(answer).toMatchObject({ status: 201, body: { state: "waiting" } });
});

test("a decision by the caller of the request fails with 403, and another approver may decide", async () => {
  const { grants } = setup();
  const id = requestIdOf(
    await grants.createGrantRequest({ idempotencyKey: "k-1", body: request("agent-a") }),
  );

  const self = await grants.decideGrantRequest({
    id,
    body: { decision: "approve", decidedBy: "agent-a" },
  });
  expect(self).toMatchObject({ status: 403 });
  expect(await grants.readGrantRequest({ id })).toMatchObject({ body: { state: "waiting" } });

  const other = await grants.decideGrantRequest({
    id,
    body: { decision: "approve", decidedBy: "approver-b" },
  });
  expect(other).toMatchObject({ status: 200, body: { state: "granted" } });
});

test("a decision with another outcome than the stored one fails with 409, also after expiry", async () => {
  const { grants, clock } = setup();
  const id = requestIdOf(
    await grants.createGrantRequest({ idempotencyKey: "k-1", body: request("agent-a") }),
  );
  await grants.decideGrantRequest({ id, body: { decision: "approve", decidedBy: "approver-b" } });
  const other = await grants.decideGrantRequest({
    id,
    body: { decision: "refuse", decidedBy: "approver-c" },
  });
  expect(other).toMatchObject({ status: 409 });

  const late = requestIdOf(
    await grants.createGrantRequest({ idempotencyKey: "k-2", body: request("agent-a") }),
  );
  clock.moveTo(justAfterFourteenDays);
  const expired = await grants.decideGrantRequest({
    id: late,
    body: { decision: "approve", decidedBy: "approver-b" },
  });
  expect(expired).toMatchObject({ status: 409 });
});

test("a repeat decision with the same outcome returns the stored result, and an unknown id fails with 404", async () => {
  const { grants } = setup();
  const id = requestIdOf(
    await grants.createGrantRequest({ idempotencyKey: "k-1", body: request("agent-a") }),
  );
  const first = await grants.decideGrantRequest({
    id,
    body: { decision: "approve", decidedBy: "approver-b" },
  });
  const repeat = await grants.decideGrantRequest({
    id,
    body: { decision: "approve", decidedBy: "approver-c" },
  });
  expect(repeat).toMatchObject({ status: 200 });
  expect(repeat.body).toEqual(first.body);

  const unknown = await grants.decideGrantRequest({
    id: "no-such-request",
    body: { decision: "approve", decidedBy: "approver-b" },
  });
  expect(unknown).toMatchObject({ status: 404 });
});

test("revokeGrant sets revokedAt, and removeGrantRequest ends the grant of the request", async () => {
  const { grants, clock } = setup();
  const grant = await grantOf(grants, "agent-a");
  expect(grant.revokedAt).toBeNull();

  const revoked = await grants.revokeGrant({ id: grant.id });
  expect(okBody(revoked).revokedAt).toBe(clock.now().toISOString());

  const other = await grantOf(grants, "agent-b");
  expect(await grants.removeGrantRequest({ id: other.requestId })).toMatchObject({ status: 204 });
  expect(okBody(await grants.listGrants({ caller: "agent-b" }))).toEqual([
    expect.objectContaining({ revokedAt: expect.any(String) }),
  ]);
});

test("a repeat revokeGrant returns the stored grant with the same revokedAt, and an unknown id fails with 404", async () => {
  const { grants, clock } = setup();
  const grant = await grantOf(grants, "agent-a");
  const first = await grants.revokeGrant({ id: grant.id });

  clock.moveTo("2026-12-02T09:00:00.000Z");
  const repeat = await grants.revokeGrant({ id: grant.id });
  expect(repeat).toMatchObject({ status: 200 });
  expect(okBody(repeat).revokedAt).toBe(okBody(first).revokedAt);

  expect(await grants.revokeGrant({ id: "no-such-grant" })).toMatchObject({ status: 404 });
});

test("a waiting grant request expires once now moves past fourteen days", async () => {
  const { grants, clock } = setup();
  const id = requestIdOf(await grants.createGrantRequest({ idempotencyKey: "k-1", body: request() }));

  clock.moveTo(fourteenDaysLater);
  expect(await grants.readGrantRequest({ id })).toMatchObject({ body: { state: "waiting" } });

  clock.moveTo(justAfterFourteenDays);
  expect(await grants.readGrantRequest({ id })).toMatchObject({ body: { state: "expired" } });
});

test("putApprovalPolicy fails with 412 for a stale If-Match, returns the new version for a current one, and fails with 400 without If-Match", async () => {
  const { grants } = setup();
  const stale = await grants.putApprovalPolicy({
    provider: "github",
    service: "*",
    ifMatch: '"7"',
    body: { policy: "approve" },
  });
  expect(stale).toMatchObject({ status: 412 });

  const current = await grants.putApprovalPolicy({
    provider: "github",
    service: "*",
    ifMatch: '"0"',
    body: { policy: "approve" },
  });
  expect(current).toMatchObject({ status: 200, body: { policy: "approve", version: 1 } });

  const missing = await grants.putApprovalPolicy({
    provider: "github",
    service: "*",
    body: { policy: "refuse" },
  });
  expect(missing).toMatchObject({ status: 400 });
});

test("createGrantRequest returns the first request for the same key and body, fails with 409 for another body, and fails with 400 without a key", async () => {
  const { grants } = setup();
  const first = await grants.createGrantRequest({ idempotencyKey: "key-1", body: request("agent-a") });
  const replay = await grants.createGrantRequest({ idempotencyKey: "key-1", body: request("agent-a") });
  expect(replay).toMatchObject({ status: 201 });
  expect(requestIdOf(replay)).toBe(requestIdOf(first));

  const otherBody = await grants.createGrantRequest({ idempotencyKey: "key-1", body: request("agent-b") });
  expect(otherBody).toMatchObject({ status: 409 });

  const missingKey = await grants.createGrantRequest({ body: request("agent-a") });
  expect(missingKey).toMatchObject({ status: 400 });
});
