import { expect, test } from "vitest";
import {
  countHighAndCritical,
  imageScanWarnings,
  renderImageScanReport,
  targetsFromLock,
} from "./image-scan-report.js";

const digest = "sha256:" + "a".repeat(64);
const mirrorDigest = "sha256:" + "b".repeat(64);
const signer =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1";

test("names each Kore-built target by its lock entry and pins it by digest", () => {
  const lock = {
    version: 1,
    authorizedSigners: [signer],
    entries: {
      "static-frontend": {
        image: "ghcr.io/corekraft/kore/static-frontend-template",
        digest,
        signer,
      },
    },
  };
  expect(targetsFromLock(JSON.stringify(lock), "kore-built")).toEqual([
    {
      name: "static-frontend",
      series: "kore-built",
      reference: `ghcr.io/corekraft/kore/static-frontend-template@${digest}`,
    },
  ]);
});

test("reads the mirror reference of each platform image entry as a mirrored target", () => {
  const mirror = `ghcr.io/corekraft/kore/mirror/registry@${mirrorDigest}`;
  const lock = {
    version: 1,
    authorizedSigners: [signer],
    entries: {
      registry: {
        upstream: "registry:3.1.2",
        upstreamDigest: mirrorDigest,
        mirror,
        provenance: { signed: true },
        signer,
      },
    },
  };
  expect(targetsFromLock(JSON.stringify(lock), "mirrored")).toEqual([
    { name: "registry", series: "mirrored", reference: mirror },
  ]);
});

test("refuses a locked entry with no digest, and names the entry", () => {
  const lock = {
    version: 1,
    authorizedSigners: [signer],
    entries: {
      backstage: { image: "ghcr.io/corekraft/kore/backstage", signer },
    },
  };
  expect(() => targetsFromLock(JSON.stringify(lock), "kore-built")).toThrow(
    "Locked entry backstage has no digest. Pin it by digest in the release lock, then scan again.",
  );
});

test("counts only the High and Critical matches of a Grype report", () => {
  const report = {
    matches: [
      { vulnerability: { id: "CVE-2026-0001", severity: "Critical" } },
      { vulnerability: { id: "CVE-2026-0002", severity: "High" } },
      { vulnerability: { id: "CVE-2026-0003", severity: "High" } },
      { vulnerability: { id: "CVE-2026-0004", severity: "Medium" } },
      { vulnerability: { id: "CVE-2026-0005", severity: "Low" } },
    ],
  };
  expect(countHighAndCritical(JSON.stringify(report))).toEqual({
    high: 2,
    critical: 1,
  });
});

test("renders the database build date and each series in its own table, with the expired ignore entries", () => {
  const report = renderImageScanReport({
    databaseBuilt: "2026-12-12T06:22:59Z",
    findings: [
      {
        target: {
          name: "canary-prober",
          series: "kore-built",
          reference: `ghcr.io/corekraft/kore/canary-prober@${digest}`,
        },
        high: 2,
        critical: 0,
      },
      {
        target: {
          name: "registry",
          series: "mirrored",
          reference: `ghcr.io/corekraft/kore/mirror/registry@${mirrorDigest}`,
        },
        high: 0,
        critical: 1,
      },
    ],
    expired: [
      {
        vulnerability: "CVE-2025-0002",
        reason: "Accepted before the fix shipped",
        expires: "2026-12-01",
      },
    ],
  });
  expect(report).toBe(
    [
      "# Image vulnerability report",
      "",
      "Mode: audit. A finding warns and fails no job or merge.",
      "Vulnerability database built: 2026-12-12T06:22:59Z",
      "",
      "## Kore-built images",
      "",
      "| Image | Reference | High | Critical |",
      "| --- | --- | ---: | ---: |",
      `| canary-prober | ghcr.io/corekraft/kore/canary-prober@${digest} | 2 | 0 |`,
      "",
      "## Mirrored images",
      "",
      "| Image | Reference | High | Critical |",
      "| --- | --- | ---: | ---: |",
      `| registry | ghcr.io/corekraft/kore/mirror/registry@${mirrorDigest} | 0 | 1 |`,
      "",
      "## Expired ignore entries",
      "",
      "- CVE-2025-0002 expired on 2026-12-01 and is no longer ignored.",
      "",
    ].join("\n"),
  );
});

test("warns once for each series with a High or Critical finding and once for each expired ignore entry", () => {
  const findings = [
    {
      target: {
        name: "canary-prober",
        series: "kore-built" as const,
        reference: "r1",
      },
      high: 2,
      critical: 0,
    },
    {
      target: {
        name: "registry",
        series: "mirrored" as const,
        reference: "r2",
      },
      high: 0,
      critical: 0,
    },
  ];
  expect(
    imageScanWarnings({
      findings,
      expired: [
        {
          vulnerability: "CVE-2025-0002",
          reason: "Accepted before the fix shipped",
          expires: "2026-12-01",
        },
      ],
    }),
  ).toEqual([
    "::warning title=Image scan::Kore-built images have 2 High and 0 Critical findings. Read the image scan report.",
    "::warning title=Image scan::Ignore entry CVE-2025-0002 expired on 2026-12-01 and is no longer ignored. Renew it with a reason and a new date, or remove it.",
  ]);
});
