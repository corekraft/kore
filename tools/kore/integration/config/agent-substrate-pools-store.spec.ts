import { expect, test } from "vitest";
import {
  createPools,
  identitiesOf,
  textOf,
} from "./substrate-pools-support.js";

test("the store Secret holds one key pair for each identity and a closed and an open identities file", async () => {
  const { secret } = (await createPools()).sent[5]!;
  expect(Object.keys(secret.data).sort()).toEqual([
    "reader-access-key-id",
    "reader-secret-access-key",
    "s3-closed.json",
    "s3-open.json",
    "writer-access-key-id",
    "writer-secret-access-key",
  ]);
  const pair = (who: string) => ({
    accessKey: textOf(secret, `${who}-access-key-id`),
    secretKey: textOf(secret, `${who}-secret-access-key`),
  });
  for (const who of ["writer", "reader"]) {
    expect(pair(who).accessKey).toMatch(/^[0-9a-f]{20}$/);
    expect(pair(who).secretKey).toMatch(/^[0-9a-f]{40}$/);
  }
  expect(pair("writer").secretKey).not.toBe(pair("reader").secretKey);
  const tags = "ate-golden/atespaces/golden-space/tags/*";
  const reader = {
    name: "golden-digest-reader",
    credentials: [pair("reader")],
    actions: [`Read:${tags}`, `List:${tags}`],
  };
  const writer = (actions: string[]) => ({
    name: "substrate-writer",
    credentials: [pair("writer")],
    actions: actions.map((action) => `${action}:ate-golden`),
  });
  expect(identitiesOf(secret, "s3-closed.json")).toEqual([
    writer(["Read", "List"]),
    reader,
  ]);
  expect(identitiesOf(secret, "s3-open.json")).toEqual([
    writer(["Read", "List", "Write", "Tagging"]),
    reader,
  ]);
});

test("an error message of the cluster that repeats an entry of the store Secret does not print it", async () => {
  let echoed: string[] = [];
  const { error } = await createPools((secret) => {
    if (secret.metadata.name !== "ate-golden-store") {
      return { status: 201 };
    }
    echoed = Object.keys(secret.data).flatMap((entry) => [
      secret.data[entry]!,
      textOf(secret, entry),
    ]);
    return { status: 422, message: `bad values ${echoed.join(" ")}` };
  });
  expect(error).toContain("bad values <redacted>");
  for (const value of echoed) {
    expect(error).not.toContain(value);
  }
});

test.each(["", "*", "team/*"])(
  "refuses the atespace '%s', which is not one fixed name, and creates no Secret",
  async (atespace) => {
    const { sent, error } = await createPools(undefined, atespace);
    expect(sent).toEqual([]);
    expect(error).toBe(
      `the atespace "${atespace}" is not one fixed name; set the value store.atespace of the chart platform-substrate-pools to the atespace of the sandbox template (lower-case letters, digits and hyphens)`,
    );
  },
);
