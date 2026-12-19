import { expect, test, vi } from "vitest";
import type { CredentialPort } from "./credential.js";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import { memoryAsyncStore, type AsyncRecordStore } from "./store.js";
import { withdrawMember } from "./withdraw.js";

const agentInProd: AttachmentRecord = {
  member: "agent-7",
  memberKind: "agent",
  environment: "prod",
  product: "flags",
  state: "attached",
  withdrawWanted: false,
};
const agentInNonprod: AttachmentRecord = {
  ...agentInProd,
  environment: "nonprod",
};

const idFor = (requestId: string): string => `credential-for-${requestId}`;

async function storeWith(seed: AttachmentRecord[]): Promise<AsyncRecordStore> {
  const store = memoryAsyncStore();
  for (const record of seed) {
    await store.put(record);
  }
  return store;
}

function countingCredentials(withCredentials: AttachmentRecord[] = []): {
  credentials: CredentialPort;
  revoked: string[];
  issue: ReturnType<typeof vi.fn>;
} {
  const revoked: string[] = [];
  const held = new Set(withCredentials.map((record) => attachmentKey(record)));
  const issue = vi.fn((requestId: string) => idFor(requestId));
  const credentials: CredentialPort = {
    issue,
    find: vi.fn((requestId: string) =>
      held.has(requestId) ? idFor(requestId) : undefined,
    ),
    markInUse: vi.fn(),
    revoke: vi.fn((id: string) => {
      revoked.push(id);
    }),
    isValid: vi.fn((id: string) => !revoked.includes(id)),
  };
  return { credentials, revoked, issue };
}

function withdrawingAdapter(calls: AttachmentRequest[]): ProductAdapter {
  return {
    attach: async () => ({ kind: "accepted" }),
    withdraw: async (request) => {
      calls.push(request);
    },
  };
}

const unreachableAdapter: ProductAdapter = {
  attach: async () => ({ kind: "accepted" }),
  withdraw: async () => {
    throw new AdapterUnreachable(
      "The flag service did not answer.",
      "Deploy again when the flag service is up.",
    );
  },
};

test("withdraws each attached record of one agent and lists both as withdrawn", async () => {
  const calls: AttachmentRequest[] = [];
  const store = await storeWith([agentInProd, agentInNonprod]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter(calls),
    countingCredentials().credentials,
  );
  expect(calls.map((call) => call.environment)).toEqual(["prod", "nonprod"]);
  expect(await store.list()).toEqual([
    { ...agentInProd, state: "withdrawn", withdrawWanted: false },
    { ...agentInNonprod, state: "withdrawn", withdrawWanted: false },
  ]);
});

test("withdraws a pending record and leaves a failed record of the same agent as it is", async () => {
  const pending: AttachmentRecord = { ...agentInProd, state: "pending" };
  const failed: AttachmentRecord = { ...agentInNonprod, state: "failed" };
  const store = await storeWith([pending, failed]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    countingCredentials().credentials,
  );
  expect(await store.list()).toEqual([
    { ...pending, state: "withdrawn", withdrawWanted: false },
    failed,
  ]);
});

test("a repeat call changes nothing once every record is withdrawn", async () => {
  const calls: AttachmentRequest[] = [];
  const store = await storeWith([agentInProd, agentInNonprod]);
  const credentials = countingCredentials().credentials;
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter(calls),
    credentials,
  );
  const afterFirstCall = await store.list();
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter(calls),
    credentials,
  );
  expect(await store.list()).toEqual(afterFirstCall);
  expect(calls).toHaveLength(2);
});

test("an unreachable product sets withdrawWanted and keeps the record attached", async () => {
  const store = await storeWith([agentInProd]);
  await withdrawMember(
    "agent-7",
    store,
    () => unreachableAdapter,
    countingCredentials().credentials,
  );
  expect(await store.list()).toEqual([
    { ...agentInProd, state: "attached", withdrawWanted: true },
  ]);
});

test("a withdrawal that succeeds clears withdrawWanted left by an earlier unreachable product", async () => {
  const wanted: AttachmentRecord = { ...agentInProd, withdrawWanted: true };
  const store = await storeWith([wanted]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    countingCredentials().credentials,
  );
  expect(await store.list()).toEqual([
    { ...wanted, state: "withdrawn", withdrawWanted: false },
  ]);
});

test("leaves the records of other members as they are", async () => {
  const otherAgent: AttachmentRecord = { ...agentInProd, member: "agent-8" };
  const store = await storeWith([agentInProd, otherAgent]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    countingCredentials().credentials,
  );
  expect(await store.list()).toEqual([
    { ...agentInProd, state: "withdrawn", withdrawWanted: false },
    otherAgent,
  ]);
});

test("an error that is not AdapterUnreachable makes withdrawMember throw and changes no record", async () => {
  const brokenAdapter: ProductAdapter = {
    attach: async () => ({ kind: "accepted" }),
    withdraw: async () => {
      throw new Error("The flag adapter has no URL configured.");
    },
  };
  const store = await storeWith([agentInProd]);
  await expect(
    withdrawMember(
      "agent-7",
      store,
      () => brokenAdapter,
      countingCredentials().credentials,
    ),
  ).rejects.toThrow("The flag adapter has no URL configured.");
  expect(await store.list()).toEqual([agentInProd]);
});

test("an accepted withdrawal revokes the credential of the record once", async () => {
  const { credentials, revoked } = countingCredentials([agentInProd]);
  const store = await storeWith([agentInProd]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    credentials,
  );
  expect(revoked).toEqual([idFor(attachmentKey(agentInProd))]);
  expect(credentials.isValid(idFor(attachmentKey(agentInProd)))).toBe(false);
});

test("a repeat call revokes no credential again", async () => {
  const { credentials, revoked } = countingCredentials([agentInProd]);
  const store = await storeWith([agentInProd]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    credentials,
  );
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    credentials,
  );
  expect(revoked).toHaveLength(1);
});

test("a record with no credential gets no revoke and no new credential", async () => {
  const { credentials, revoked, issue } = countingCredentials([]);
  const store = await storeWith([agentInProd]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    credentials,
  );
  expect(revoked).toEqual([]);
  expect(issue).not.toHaveBeenCalled();
  expect(await store.list()).toEqual([
    { ...agentInProd, state: "withdrawn", withdrawWanted: false },
  ]);
});

test("an unreachable product revokes no credential", async () => {
  const { credentials, revoked } = countingCredentials([agentInProd]);
  const store = await storeWith([agentInProd]);
  await withdrawMember("agent-7", store, () => unreachableAdapter, credentials);
  expect(revoked).toEqual([]);
});

test("a withdrawal revokes no credential of another member", async () => {
  const otherAgent: AttachmentRecord = { ...agentInProd, member: "agent-8" };
  const { credentials, revoked } = countingCredentials([
    agentInProd,
    otherAgent,
  ]);
  const store = await storeWith([agentInProd, otherAgent]);
  await withdrawMember(
    "agent-7",
    store,
    () => withdrawingAdapter([]),
    credentials,
  );
  expect(revoked).toEqual([idFor(attachmentKey(agentInProd))]);
});

test("a failing withdrawal that is not unreachable revokes no credential", async () => {
  const { credentials, revoked } = countingCredentials([agentInProd]);
  const brokenAdapter: ProductAdapter = {
    attach: async () => ({ kind: "accepted" }),
    withdraw: async () => {
      throw new Error("The flag adapter has no URL configured.");
    },
  };
  const store = await storeWith([agentInProd]);
  await expect(
    withdrawMember("agent-7", store, () => brokenAdapter, credentials),
  ).rejects.toThrow();
  expect(revoked).toEqual([]);
});
