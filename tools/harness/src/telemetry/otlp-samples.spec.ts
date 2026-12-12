import { describe, expect, it } from "vitest";
import { otlpCaptureToSamples } from "./otlp-samples.js";

const SOURCE = "capture.jsonl";
const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
const SPAN = "00f067aa0ba902b7";

const named = (key: string, value: string) => ({
  key,
  value: { stringValue: value },
});

const httpSpan = (overrides: Record<string, unknown> = {}) => ({
  traceId: TRACE,
  spanId: SPAN,
  name: "GET /api/health",
  kind: 2,
  status: { code: 1 },
  attributes: [named("http.request.method", "GET")],
  ...overrides,
});

const exportOf = (spans: unknown[]) => ({
  resourceSpans: [
    {
      resource: { attributes: [named("service.name", "kore-bff")] },
      scopeSpans: [{ spans }],
    },
  ],
});

const captureOf = (...exports: unknown[]) =>
  exports.map((entry) => JSON.stringify(entry)).join("\n");

const spanOf = (spans: unknown[]) =>
  otlpCaptureToSamples(captureOf(exportOf(spans)), SOURCE).samples[1];

describe("otlpCaptureToSamples places resources and spans", () => {
  it("puts each resource sample before the spans it carries", () => {
    const { samples } = otlpCaptureToSamples(
      captureOf(exportOf([httpSpan()])),
      SOURCE,
    );

    expect(samples.map((sample) => Object.keys(sample)[0])).toEqual([
      "resource",
      "span",
    ]);
    expect(samples[0]).toEqual({
      resource: { attributes: [{ name: "service.name", value: "kore-bff" }] },
    });
  });

  it("names a span kind by its OTLP number, and an unspecified one as internal", () => {
    expect(spanOf([httpSpan({ kind: 3 })])).toMatchObject({
      span: { kind: "client" },
    });
    expect(spanOf([httpSpan({ kind: 0 })])).toMatchObject({
      span: { kind: "internal" },
    });
  });

  it("refuses a span kind that OTLP does not define, and names it", () => {
    expect(() => spanOf([httpSpan({ kind: 9 })])).toThrow(
      `span kind 9 is not an OTLP span kind in ${SOURCE}`,
    );
  });

  it("names an error status and carries its message", () => {
    expect(
      spanOf([httpSpan({ status: { code: 2, message: "boom" } })]),
    ).toMatchObject({ span: { status: { code: "error", message: "boom" } } });
  });
});

describe("otlpCaptureToSamples reads attribute values", () => {
  it("reads an int attribute from its OTLP string and keeps the other scalar kinds", () => {
    const attributes = [
      { key: "http.response.status_code", value: { intValue: "200" } },
      { key: "http.retry", value: { boolValue: false } },
      { key: "rpc.score", value: { doubleValue: 1.5 } },
    ];

    expect(spanOf([httpSpan({ attributes })])).toMatchObject({
      span: {
        attributes: [
          { name: "http.response.status_code", value: 200 },
          { name: "http.retry", value: false },
          { name: "rpc.score", value: 1.5 },
        ],
      },
    });
  });

  it("leaves out an attribute with a map value and lists it as unsupported", () => {
    const attributes = [
      { key: "http.request.method", value: { stringValue: "GET" } },
      { key: "app.context", value: { kvlistValue: { values: [] } } },
    ];
    const capture = otlpCaptureToSamples(
      captureOf(exportOf([httpSpan({ attributes })])),
      SOURCE,
    );

    expect(capture.samples[1]).toMatchObject({
      span: { attributes: [{ name: "http.request.method", value: "GET" }] },
    });
    expect(capture.unsupported).toEqual(["attribute with kvlistValue"]);
  });
});

describe("otlpCaptureToSamples lists span events and links as unsupported", () => {
  it("sends the span without its events and links, and names what it left out", () => {
    const capture = otlpCaptureToSamples(
      captureOf(
        exportOf([httpSpan({ events: [{ name: "exception" }], links: [{}] })]),
      ),
      SOURCE,
    );

    expect(capture.samples[1]).toMatchObject({
      span: { span_events: [], span_links: [] },
    });
    expect(capture.unsupported).toEqual(["span event", "span link"]);
  });
});

describe("otlpCaptureToSamples reads a whole capture", () => {
  it("skips the blank lines, so an empty capture reads as no samples", () => {
    expect(otlpCaptureToSamples("\n\n", SOURCE)).toEqual({
      samples: [],
      unsupported: [],
    });
    expect(
      otlpCaptureToSamples(`\n${captureOf(exportOf([httpSpan()]))}\n\n`, SOURCE)
        .samples,
    ).toHaveLength(2);
  });

  it("lists metrics and log records as unsupported instead of dropping them silently", () => {
    const { samples, unsupported } = otlpCaptureToSamples(
      captureOf(
        { resourceMetrics: [{ scopeMetrics: [{ metrics: [{}] }] }] },
        { resourceLogs: [{ scopeLogs: [{ logRecords: [{}] }] }] },
      ),
      SOURCE,
    );

    expect(samples).toEqual([]);
    expect(unsupported).toEqual(["metric", "log record"]);
  });

  it("names a line that is valid JSON but not an OTLP export, and says how to fix it", () => {
    const notExport = `Line 1 of ${SOURCE} is not an OTLP/JSON export. Write the capture`;
    const lines = [
      "null",
      captureOf({ resourceSpans: [{}] }),
      captureOf({ resourceSpans: [{ scopeSpans: [{}] }] }),
      captureOf(exportOf([httpSpan({ attributes: [{ key: "x" }] })])),
    ];

    for (const line of lines) {
      expect(() => otlpCaptureToSamples(line, SOURCE)).toThrow(notExport);
    }
  });

  it("names the line that is not JSON and says how the capture must be written", () => {
    expect(() =>
      otlpCaptureToSamples(`${captureOf(exportOf([]))}\n{not json`, SOURCE),
    ).toThrow(
      `Line 2 of ${SOURCE} is not JSON. Write the capture as one OTLP/JSON export per line, as the OpenTelemetry Collector file exporter does.`,
    );
  });
});
