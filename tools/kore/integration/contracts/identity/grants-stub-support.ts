export type Problem = { type: string; title: string; status: number; detail: string; fix: string; retryable: boolean; code?: string };
export type Answer<Body> = { status: number; body: Body | Problem };
export type GrantRequestState = "granted" | "waiting" | "refused" | "expired" | "removed";
export type GrantRequestInput = { caller: string; provider: string; component: string; scopes: string[] };
export type GrantRequest = GrantRequestInput & { id: string; state: GrantRequestState; createdAt: string; expiresAt: string };
export type Decision = { decision: "approve" | "refuse"; reason?: string; decidedBy: string };
export type Grant = { id: string; requestId: string; caller: string; provider: string; component: string; scopes: string[]; grantedAt: string; revokedAt: string | null; decidedBy: string | null };
export type PolicyName = "approve" | "review" | "refuse";
export type ApprovalPolicy = { policy: PolicyName; version: number };
export type GrantsStubOptions = { now: () => Date; approvedNames?: Record<string, string[]> };
export type WorkerIdentityInput = { sandboxId: string; suborg: string; product: string; lane: string; idea: string; requestedBy: string; role?: string; egress: string[]; secrets: string[]; expiresAt: string };
export type WorkerIdentityState = "active" | "revoked" | "expired";
export type WorkerIdentity = WorkerIdentityInput & { workerIdentityId: string; state: WorkerIdentityState };

type ScopeQuery = { provider?: string; caller?: string };
type GrantRequestQuery = ScopeQuery & { state?: GrantRequestState };
type PutPolicyInput = { provider: string; service: string; ifMatch?: string | undefined; body: { policy: PolicyName } };
type StubState = {
  now: () => Date;
  sequence: number;
  requests: Map<string, GrantRequest>;
  grants: Map<string, Grant>;
  policies: Map<string, ApprovalPolicy>;
  keys: Map<string, { fingerprint: string; answer: GrantRequest }>;
  approvedNames: Map<string, Set<string>>;
  workerIdentities: Map<string, WorkerIdentity>;
  workerBySandbox: Map<string, string>;
  endedSandboxes: Set<string>;
};

const waitingMs = 14 * 24 * 60 * 60 * 1000;
const maxWorkerLifetimeMs = 24 * 60 * 60 * 1000;
const stateByPolicy: Record<PolicyName, GrantRequestState> = { approve: "granted", review: "waiting", refuse: "refused" };
const unsetPolicy: ApprovalPolicy = { policy: "review", version: 0 };

function ok<Body>(status: number, body: Body): Answer<Body> {
  return { status, body };
}

function problem(status: number, title: string, detail: string, fix: string): Answer<never> {
  return { status, body: { type: "about:blank", title, status, detail, fix, retryable: false } };
}

function noRequest(id: string): Answer<never> {
  return problem(404, "No grant request has this id", `No grant request has the id ${id}.`, "Read the id from listGrantRequests, then send the call again.");
}

function policyKey(provider: string, service: string): string {
  return JSON.stringify([provider, service]);
}

function nextId(state: StubState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

function settle(state: StubState): void {
  const nowMs = state.now().getTime();
  for (const request of state.requests.values()) {
    if (request.state === "waiting" && nowMs > Date.parse(request.expiresAt)) {
      state.requests.set(request.id, { ...request, state: "expired" });
    }
  }
}

function issueGrant(state: StubState, request: GrantRequest, decidedBy: string | null): void {
  const id = nextId(state, "grant");
  const grantedAt = state.now().toISOString();
  state.grants.set(id, { id, requestId: request.id, caller: request.caller, provider: request.provider, component: request.component, scopes: request.scopes, grantedAt, revokedAt: null, decidedBy });
}

function endGrantsOf(state: StubState, requestId: string): void {
  for (const grant of state.grants.values()) {
    if (grant.requestId === requestId && grant.revokedAt === null) {
      state.grants.set(grant.id, { ...grant, revokedAt: state.now().toISOString() });
    }
  }
}

function matches(item: ScopeQuery & { state?: string }, query: GrantRequestQuery): boolean {
  return (query.provider === undefined || item.provider === query.provider) && (query.caller === undefined || item.caller === query.caller) && (query.state === undefined || item.state === query.state);
}

function createGrantRequest(state: StubState, { idempotencyKey, body }: { idempotencyKey?: string; body: GrantRequestInput }): Answer<GrantRequest> {
  if (!idempotencyKey) {
    return problem(400, "The Idempotency-Key header is missing", "A createGrantRequest call needs the Idempotency-Key header, so that a retry returns the first request.", "Send the header Idempotency-Key with a new value for each new grant request.");
  }
  settle(state);
  const { caller, provider, component, scopes } = body;
  const fingerprint = JSON.stringify([caller, provider, component, scopes]);
  const earlier = state.keys.get(idempotencyKey);
  if (earlier !== undefined && earlier.fingerprint !== fingerprint) {
    return problem(409, "The Idempotency-Key was used with another body", "The key was used before for a grant request with another body.", "Send a new Idempotency-Key for the new body, or send the first body with the first key.");
  }
  if (earlier !== undefined) {
    return ok(201, earlier.answer);
  }
  const createdAt = state.now();
  const id = nextId(state, "request");
  const policy = state.policies.get(policyKey(provider, "*")) ?? unsetPolicy;
  const request: GrantRequest = { id, caller, provider, component, scopes, state: stateByPolicy[policy.policy], createdAt: createdAt.toISOString(), expiresAt: new Date(createdAt.getTime() + waitingMs).toISOString() };
  state.requests.set(id, request);
  if (request.state === "granted") {
    issueGrant(state, request, null);
  }
  state.keys.set(idempotencyKey, { fingerprint, answer: request });
  return ok(201, request);
}

function listGrantRequests(state: StubState, query: GrantRequestQuery): Answer<GrantRequest[]> {
  settle(state);
  return ok(200, [...state.requests.values()].filter((request) => matches(request, query)));
}

function readGrantRequest(state: StubState, id: string): Answer<GrantRequest> {
  settle(state);
  const request = state.requests.get(id);
  return request === undefined ? noRequest(id) : ok(200, request);
}

function removeGrantRequest(state: StubState, id: string): Answer<undefined> {
  settle(state);
  const request = state.requests.get(id);
  if (request !== undefined) {
    state.requests.set(id, { ...request, state: "removed" });
    endGrantsOf(state, id);
  }
  return ok(204, undefined);
}

function decideGrantRequest(state: StubState, id: string, body: Decision): Answer<GrantRequest> {
  settle(state);
  const request = state.requests.get(id);
  if (request === undefined) {
    return noRequest(id);
  }
  if (body.decidedBy === request.caller) {
    return problem(403, "The caller may not decide this grant request", `${request.caller} made this grant request, so ${body.decidedBy} may not decide it.`, "Ask an approver other than the caller to send the decision.");
  }
  const outcome: GrantRequestState = body.decision === "approve" ? "granted" : "refused";
  if (request.state === outcome) {
    return ok(200, request);
  }
  if (request.state !== "waiting") {
    return problem(409, "The grant request already has a decision", `The grant request is ${request.state}, so the decision ${body.decision} cannot change it.`, "Read the grant request with readGrantRequest, then send the decision that matches its state.");
  }
  const decided: GrantRequest = { ...request, state: outcome };
  state.requests.set(id, decided);
  if (outcome === "granted") {
    issueGrant(state, decided, body.decidedBy);
  }
  return ok(200, decided);
}

function revokeGrant(state: StubState, id: string): Answer<Grant> {
  const grant = state.grants.get(id);
  if (grant === undefined) {
    return problem(404, "No grant has this id", `No grant has the id ${id}.`, "Read the id from listGrants, then send the call again.");
  }
  if (grant.revokedAt !== null) {
    return ok(200, grant);
  }
  const revoked: Grant = { ...grant, revokedAt: state.now().toISOString() };
  state.grants.set(id, revoked);
  return ok(200, revoked);
}

function putApprovalPolicy(state: StubState, { provider, service, ifMatch, body }: PutPolicyInput): Answer<ApprovalPolicy> {
  if (ifMatch === undefined) {
    return problem(400, "The If-Match header is missing", "putApprovalPolicy needs the version of the policy that the caller read.", "Read the policy with readApprovalPolicy, then send its version as If-Match.");
  }
  const key = policyKey(provider, service);
  const current = state.policies.get(key) ?? unsetPolicy;
  if (ifMatch !== `"${current.version}"`) {
    return problem(412, "The If-Match version is not the current version", `If-Match is ${ifMatch ?? "missing"}, but the policy is at version ${current.version}.`, "Read the policy with readApprovalPolicy, then send its version as If-Match.");
  }
  const next: ApprovalPolicy = { policy: body.policy, version: current.version + 1 };
  state.policies.set(key, next);
  return ok(200, next);
}

function withCode(answer: Answer<never>, code: string): Answer<never> {
  return { status: answer.status, body: { ...(answer.body as Problem), code } };
}

function fingerprintOf(input: WorkerIdentityInput): string {
  return JSON.stringify([input.sandboxId, input.suborg, input.product, input.lane, input.idea, input.requestedBy, input.role ?? null, input.egress, input.secrets, input.expiresAt]);
}

function settleWorkers(state: StubState): void {
  const nowMs = state.now().getTime();
  for (const identity of state.workerIdentities.values()) {
    if (identity.state === "active" && nowMs > Date.parse(identity.expiresAt)) {
      state.workerIdentities.set(identity.workerIdentityId, { ...identity, state: "expired" });
      state.endedSandboxes.add(identity.sandboxId);
    }
  }
}

function issueWorkerIdentity(state: StubState, body: WorkerIdentityInput): Answer<WorkerIdentity> {
  settleWorkers(state);
  if (Date.parse(body.expiresAt) - state.now().getTime() > maxWorkerLifetimeMs) {
    return problem(400, "expiresAt is more than 24 hours ahead", `The worker identity for ${body.sandboxId} would end more than 24 hours after the request.`, "Send an expiresAt at most 24 hours after the request.");
  }
  if (state.endedSandboxes.has(body.sandboxId)) {
    return problem(409, "The sandbox has ended", `The sandbox ${body.sandboxId} has ended, so no worker identity is issued for it again.`, "Start a new sandbox with a new sandboxId, then send the call again.");
  }
  const earlierId = state.workerBySandbox.get(body.sandboxId);
  if (earlierId !== undefined) {
    const earlier = state.workerIdentities.get(earlierId) as WorkerIdentity;
    if (fingerprintOf(earlier) === fingerprintOf(body)) {
      return ok(200, earlier);
    }
    return problem(409, "The sandboxId was used with another body", `The sandboxId ${body.sandboxId} has a worker identity with another body.`, "Send the first body again, or start a new sandbox with a new sandboxId.");
  }
  const approvedHere = state.approvedNames.get(body.suborg) ?? new Set<string>();
  const unapproved = [...body.egress, ...body.secrets].find((name) => !approvedHere.has(name));
  if (unapproved !== undefined) {
    return withCode(problem(422, "A grant name is not approved", `The grant ${unapproved} is not approved for the suborg ${body.suborg}.`, "Ask the provider approver to approve the grant name, or remove it from the request."), "GRANT_NOT_APPROVED");
  }
  const workerIdentityId = nextId(state, "worker");
  const identity: WorkerIdentity = { ...body, workerIdentityId, state: "active" };
  state.workerIdentities.set(workerIdentityId, identity);
  state.workerBySandbox.set(body.sandboxId, workerIdentityId);
  return ok(201, identity);
}

function readWorkerIdentity(state: StubState, id: string): Answer<WorkerIdentity> {
  settleWorkers(state);
  const identity = state.workerIdentities.get(id);
  return identity === undefined ? problem(404, "No worker identity has this id", `No worker identity has the id ${id}.`, "Read the id from the answer of issueWorkerIdentity, then send the call again.") : ok(200, identity);
}

function revokeWorkerIdentity(state: StubState, id: string): Answer<undefined> {
  settleWorkers(state);
  const identity = state.workerIdentities.get(id);
  if (identity !== undefined && identity.state === "active") {
    state.workerIdentities.set(id, { ...identity, state: "revoked" });
    state.endedSandboxes.add(identity.sandboxId);
  }
  return ok(204, undefined);
}

export function createGrantsStub(options: GrantsStubOptions) {
  const state: StubState = { now: options.now, sequence: 0, requests: new Map(), grants: new Map(), policies: new Map(), keys: new Map(), approvedNames: new Map(Object.entries(options.approvedNames ?? {}).map(([suborg, names]) => [suborg, new Set(names)])), workerIdentities: new Map(), workerBySandbox: new Map(), endedSandboxes: new Set() };
  return {
    issueWorkerIdentity: async (input: { body: WorkerIdentityInput }) => issueWorkerIdentity(state, input.body),
    readWorkerIdentity: async (input: { id: string }) => readWorkerIdentity(state, input.id),
    revokeWorkerIdentity: async (input: { id: string }) => revokeWorkerIdentity(state, input.id),
    createGrantRequest: async (input: { idempotencyKey?: string; body: GrantRequestInput }) => createGrantRequest(state, input),
    listGrantRequests: async (query: GrantRequestQuery) => listGrantRequests(state, query),
    readGrantRequest: async (input: { id: string }) => readGrantRequest(state, input.id),
    removeGrantRequest: async (input: { id: string }) => removeGrantRequest(state, input.id),
    decideGrantRequest: async (input: { id: string; body: Decision }) => decideGrantRequest(state, input.id, input.body),
    listGrants: async (query: ScopeQuery) => ok(200, [...state.grants.values()].filter((grant) => matches(grant, query))),
    revokeGrant: async (input: { id: string; body?: { reason?: string } }) => revokeGrant(state, input.id),
    putApprovalPolicy: async (input: PutPolicyInput) => putApprovalPolicy(state, input),
    readApprovalPolicy: async ({ provider, service }: { provider: string; service: string }) => ok(200, state.policies.get(policyKey(provider, service)) ?? unsetPolicy),
  };
}
