import { existsSync } from "node:fs";
import { afterEach, expect, test } from "vitest";
import {
  cleanUp,
  harness,
  holdLock,
  KEY,
  output,
  type Setup,
  SHM_IS_TMPFS,
  SHORT_KEY,
  TOKEN,
  waitUntil,
} from "./openbao-seal-boot-support.js";

const memory = SHM_IS_TMPFS ? test : test.skip;

afterEach(cleanUp);

test("does nothing and reads nothing while the openbao flag is off", async () => {
  const fake = await harness({ flag: "off" });

  const result = await fake.run();

  expect(result.status).toBe(0);
  expect(result.stdout).toContain("skipped");
  expect(fake.requests).toEqual([]);
  expect(existsSync(fake.keyFile)).toBe(false);
});

memory(
  "unseals from the memory key file and removes the file once OpenBao is unsealed",
  async () => {
    const fake = await harness();

    const result = await fake.run();

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("unsealed");
    expect(fake.openBaoPolls[0]).toBe(true);
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "keeps OpenBao sealed and names the cause when the key store is down",
  async () => {
    const fake = await harness({ kvPath: "down" });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed at key-store");
    expect(result.stderr).toContain("refused or unreachable");
    expect(result.stderr).toContain("OpenBao stays sealed");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "keeps OpenBao sealed and names the HTTP status when the key store refuses the token",
  async () => {
    const fake = await harness({ storedToken: ["wrong", "token"].join("-") });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("HTTP 403");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

test("refuses a key directory that is not tmpfs and reads nothing", async () => {
  const fake = await harness({ keyDir: "scratch" });

  const result = await fake.run();

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("not tmpfs");
  expect(fake.requests).toEqual([]);
});

test("refuses a token file that is not mode 0400 and reads nothing", async () => {
  const fake = await harness({ tokenMode: 0o644 });

  const result = await fake.run();

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("must be mode 0400");
  expect(fake.requests).toEqual([]);
});

test("refuses to run without a key store address, and reads nothing", async () => {
  const fake = await harness({ kvPath: "" });

  const result = await fake.run();

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("KORE_OPENBAO_KV_URL");
  expect(fake.requests).toEqual([]);
});

memory(
  "refuses a key value that does not decode to 32 bytes and keeps no key file",
  async () => {
    const fake = await harness({ storedKey: SHORT_KEY });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("32 bytes");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "removes the key file and refuses when OpenBao does not unseal in time",
  async () => {
    const fake = await harness({ unsealable: false, timeout: 2 });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("did not unseal");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "removes a leftover key file under the lock and unseals with the new key",
  async () => {
    const fake = await harness({ precreate: true });

    const result = await fake.run();

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("unsealed");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "unseals after a run killed before its exit trap left a key file behind",
  async () => {
    const fake = await harness({ unsealable: false, timeout: 30 });
    const killed = fake.start();
    await waitUntil(() => fake.openBaoPolls.length > 0);

    killed.kill();
    await killed.done;
    expect(existsSync(fake.keyFile)).toBe(true);

    fake.allowUnseal();
    const next = await fake.run();

    expect(next.status).toBe(0);
    expect(next.stdout).toContain("unsealed");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "unseals on two runs one after the other, each leaving no key file",
  async () => {
    const fake = await harness();

    const first = await fake.run();
    const second = await fake.run();

    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("unsealed");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "refuses to run while another run holds the lock, and reads nothing",
  async () => {
    const fake = await harness();
    await holdLock(fake.lockFile);

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("holds the lock");
    expect(fake.requests).toEqual([]);
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "refuses a key value with one wrong character after a valid key, and keeps no key file",
  async () => {
    const fake = await harness({ storedKey: `${KEY}!` });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("32 bytes");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory(
  "names KORE_OPENBAO_ADDR as unreachable when OpenBao never answers",
  async () => {
    const fake = await harness({ openBaoAddr: "down", timeout: 2 });

    const result = await fake.run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("KORE_OPENBAO_ADDR is unreachable");
    expect(result.stderr).not.toContain("did not unseal");
    expect(existsSync(fake.keyFile)).toBe(false);
  },
);

memory("never prints the token or the key in any output", async () => {
  const scenarios: Partial<Setup>[] = [
    { kvPath: "down" },
    { storedToken: ["wrong", "token"].join("-") },
    { storedKey: SHORT_KEY },
    { unsealable: false, timeout: 1 },
  ];
  for (const scenario of scenarios) {
    const fake = await harness(scenario);
    const text = output(await fake.run());
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain(SHORT_KEY);
  }
});
