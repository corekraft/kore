import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../src/config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "../../src/platform/index.js";

const run = promisify(execFile);
const upstream = process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1";
const registryHost = "10.43.0.50";

test.skipIf(!upstream)(
  "the Argo CD chart renders no entry for the registry host, so the kore entry has one writer",
  async () => {
    const repository = await loadRepository("nonprod");
    const component = repository.catalog.components.find(
      (c) => c.name === "argocd",
    );
    assert.ok(component, "the catalog has no argocd component");
    const { stdout } = await run(
      "helm",
      withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      {
        maxBuffer: 64 * 1024 * 1024,
        ...envOption(helmEnv(repository, component)),
      },
    );
    const documents = parseAllDocuments(stdout).map(
      (doc) =>
        doc.toJS() as {
          kind?: string;
          metadata?: { name?: string };
          data?: Record<string, string>;
        },
    );
    const tlsConfigMaps = documents.filter(
      (doc) =>
        doc?.kind === "ConfigMap" &&
        doc.metadata?.name === "argocd-tls-certs-cm",
    );
    assert.equal(tlsConfigMaps.length, 1);
    assert.equal(
      Object.hasOwn(tlsConfigMaps[0]?.data ?? {}, registryHost),
      false,
    );
  },
);
