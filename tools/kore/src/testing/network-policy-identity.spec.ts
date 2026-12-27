import assert from "node:assert/strict";
import { test } from "vitest";
import {
  compositionOf,
  documentNamed,
  stepTemplateOf,
} from "./network-policy-identity.js";

const COMPOSITION = [
  "apiVersion: apiextensions.crossplane.io/v1",
  "kind: Composition",
  "metadata:",
  "  name: service-local",
  "spec:",
  "  pipeline:",
  "    - step: compose-grant-policies",
  "      functionRef: { name: function-go-templating }",
  "      input:",
  "        inline:",
  "          template: |",
  "            {{- $service := .observed.composite.resource.metadata.name }}",
  "            ---",
  "            kind: AuthorizationPolicy",
  "            metadata:",
  "              name: {{ $service }}--grants",
  "    - step: mark-ready",
  "      functionRef: { name: function-auto-ready }",
].join("\n");

test("the grant step's template is the step body with its indent removed, and it stops before the next step", () => {
  assert.equal(
    stepTemplateOf(COMPOSITION, "compose-grant-policies"),
    [
      "{{- $service := .observed.composite.resource.metadata.name }}",
      "---",
      "kind: AuthorizationPolicy",
      "metadata:",
      "  name: {{ $service }}--grants",
    ].join("\n"),
  );
});

test("a Composition with no grant step is refused, and the error names the missing step", () => {
  assert.throws(
    () => stepTemplateOf(COMPOSITION, "compose-missing-step"),
    /has no compose-missing-step step/,
  );
});

test("the Composition is found by its name, and a chart without it is refused by name", () => {
  assert.equal(compositionOf(COMPOSITION, "service-local"), COMPOSITION);
  assert.throws(
    () => compositionOf("kind: Service\n", "service-local"),
    /no Composition named service-local/,
  );
});

test("the identity rule is the AuthorizationPolicy named for the service, and no other document", () => {
  const rendered = [
    "---",
    "kind: Service",
    "metadata:",
    "  name: netpol-target",
    "---",
    "kind: AuthorizationPolicy",
    "metadata:",
    "  name: netpol-target--grants",
    "",
  ].join("\n");
  assert.match(
    documentNamed(rendered, "AuthorizationPolicy", "netpol-target--grants"),
    /^kind: AuthorizationPolicy$/m,
  );
  assert.throws(
    () => documentNamed(rendered, "AuthorizationPolicy", "other--grants"),
    /renders no AuthorizationPolicy named other--grants/,
  );
});
