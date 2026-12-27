import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

const overlays = ["local", "vps", "nonprod", "prod", "managed-example"];

test("acme-one-certificate is declared off in every overlay, local, vps, nonprod, prod and managed-example", async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.equal(
      environment.features?.["acme-one-certificate"],
      false,
      `the ${name} overlay holds the key acme-one-certificate as false`,
    );
  }
});

test("acme-one-certificate requires acme-dns01 and acme-issuers, and applies to nonprod and prod alone", async () => {
  const { flags } = await loadRepository("nonprod");
  assert.deepEqual(requiredFlags(flags, "acme-one-certificate"), [
    "acme-dns01",
    "acme-issuers",
  ]);
  assert.ok(appliedFlags(flags, "nonprod").includes("acme-one-certificate"));
  assert.ok(appliedFlags(flags, "prod").includes("acme-one-certificate"));
  for (const name of ["local", "vps", "managed-example"]) {
    const { flags: overlayFlags } = await loadRepository(name);
    assert.ok(
      !appliedFlags(overlayFlags, name).includes("acme-one-certificate"),
      `acme-one-certificate does not apply to the ${name} overlay`,
    );
  }
});

test("acme-one-certificate on in nonprod with acme-issuers off is refused, naming acme-issuers and the fix", async () => {
  const { environment } = await loadRepository("nonprod");
  const message = await rejectionOf(
    await withFeatures("nonprod", {
      ...environment.features,
      "acme-one-certificate": true,
      "acme-issuers": false,
    }),
  );
  assert.match(message, /acme-one-certificate.*requires acme-issuers/);
  assert.match(message, /"acme-issuers": true in the nonprod overlay/);
});

test("acme-one-certificate on in vps is refused, since the entry marks it not applicable there", async () => {
  const { environment } = await loadRepository("vps");
  const message = await rejectionOf(
    await withFeatures("vps", {
      ...environment.features,
      "acme-one-certificate": true,
    }),
  );
  assert.match(message, /acme-one-certificate.*not applicable to vps/);
});
