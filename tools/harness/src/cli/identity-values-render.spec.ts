import { describe, expect, it } from "vitest";
import {
  featureSetArgs,
  gatingFlagsIn,
  identicalModuloBaseNoise,
} from "./identity-values-render.js";

describe("gatingFlagsIn finds each feature flag a chart template reads", () => {
  it("finds a flag read through a features map variable and through the values map directly", () => {
    const templates = `{{- $features := default dict .Values.features }}
{{- if index $features "external-dns" }}
{{- if index (.Values.features | default dict) "prometheus-disk-alerts" }}`;
    expect(gatingFlagsIn(templates)).toEqual([
      "external-dns",
      "prometheus-disk-alerts",
    ]);
  });

  it("finds a flag read through the root-anchored values map as well", () => {
    expect(
      gatingFlagsIn(
        '{{ index .Values.features "otlp-route" }}\n{{ index $.Values.features "platform-apis" }}',
      ),
    ).toEqual(["otlp-route", "platform-apis"]);
  });

  it("finds a flag read with dotted access", () => {
    expect(gatingFlagsIn("{{ if .Values.features.acme-dns01 }}")).toEqual([
      "acme-dns01",
    ]);
  });

  it("ignores an index over a map that is not the features map", () => {
    expect(
      gatingFlagsIn('{{ index .Values.disk "volumeFillPercent" }}'),
    ).toEqual([]);
  });

  it("lists each flag once, in order", () => {
    expect(
      gatingFlagsIn(
        '{{ index $features "b-flag" }}\n{{ index $features "a-flag" }}\n{{ index $features "b-flag" }}',
      ),
    ).toEqual(["a-flag", "b-flag"]);
  });
});

describe("featureSetArgs renders the overlay's flags the way kore does", () => {
  it("sets each overlay flag in name order, as --set features.<flag>=<value>", () => {
    expect(
      featureSetArgs({ "window-verdict-alerts": false, "acme-dns01": true }),
    ).toEqual([
      "--set",
      "features.acme-dns01=true",
      "--set",
      "features.window-verdict-alerts=false",
    ]);
  });

  it("turns the named flag on, even when the overlay leaves it off or absent", () => {
    expect(
      featureSetArgs({ "prometheus-disk-alerts": false }, [
        "prometheus-disk-alerts",
      ]),
    ).toEqual(["--set", "features.prometheus-disk-alerts=true"]);
    expect(featureSetArgs({}, ["prometheus-disk-alerts"])).toEqual([
      "--set",
      "features.prometheus-disk-alerts=true",
    ]);
  });
});

const lines = (text: string) => text.split("\n");

describe("identicalModuloBaseNoise passes a render only when the head matches the base", () => {
  it("passes identical renders", () => {
    const same = lines("a\nb\nc");
    expect(
      identicalModuloBaseNoise({
        baseFirst: same,
        baseSecond: same,
        base: same,
        head: same,
      }),
    ).toBe(true);
  });

  it("ignores a line that differs between two renders of the base, whatever the head holds there", () => {
    expect(
      identicalModuloBaseNoise({
        baseFirst: lines("a\nchecksum: 1\nc"),
        baseSecond: lines("a\nchecksum: 2\nc"),
        base: lines("a\nchecksum: 1\nc"),
        head: lines("a\nchecksum: 9\nc"),
      }),
    ).toBe(true);
  });

  it("fails a line that the base renders keep the same but the head changes", () => {
    expect(
      identicalModuloBaseNoise({
        baseFirst: lines("a\nchecksum: 1\nc"),
        baseSecond: lines("a\nchecksum: 2\nc"),
        base: lines("a\nchecksum: 1\nc"),
        head: lines("a\nchecksum: 1\nd"),
      }),
    ).toBe(false);
  });

  it("fails when the two renders of the base differ in length, since no line can be told apart", () => {
    expect(
      identicalModuloBaseNoise({
        baseFirst: lines("a\nb"),
        baseSecond: lines("a\nb\nc"),
        base: lines("a\nb"),
        head: lines("a\nb"),
      }),
    ).toBe(false);
  });

  it("fails when the head has a different number of lines than the base", () => {
    const base = lines("a\nb");
    expect(
      identicalModuloBaseNoise({
        baseFirst: base,
        baseSecond: base,
        base,
        head: lines("a\nb\nb"),
      }),
    ).toBe(false);
  });
});

describe("gatingFlagsIn answers unknown when it cannot know each flag a template reads", () => {
  it.each([
    '{{ if get .Values.features "x-flag" }}{{ end }}',
    '{{ $f := .Values.features }}{{ if index $f "x-flag" }}{{ end }}',
    "{{ $features := default dict .Values.features }}{{ $f := $features }}",
    '{{ $features := default dict .Values.features }}{{ index $features (printf "%s" .name) }}',
    "{{ $v := .Values }}",
    '{{ get .Values "features" }}',
    '{{ index . "Values" }}',
    '{{ include "helper" $ }}',
    '{{ tpl (.Files.Get "files/a.yaml") .Values.disk }}',
    '{{ index .Values.features "Upper_Case" }}',
  ])("answers unknown for %s", (templates) => {
    expect(gatingFlagsIn(templates)).toBeUndefined();
  });

  it("reads past strings, numbers and text outside actions that hold dots, dollars or braces", () => {
    const templates = `# features of the chart. $
{{- $features := default dict .Values.features }}
{{- if index $features "x-flag" }}
{{- $a := list 0.8 (printf "%s . $ .Values" "{{ $labels.event }}") \`.* $ }}\` }}
{{ (.Files.Glob "files/*.json").AsConfig | indent 2 }}
{{ .Values.disk.volumeFillPercent }}{{ range .alerts }}{{ .name }}{{ end }}
{{- end }}`;
    expect(gatingFlagsIn(templates)).toEqual(["x-flag"]);
  });
});
