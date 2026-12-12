type Scalar = string | number | boolean;

export interface SampleCapture {
  samples: Record<string, unknown>[];
  unsupported: string[];
}

interface AnyValue {
  stringValue?: string;
  boolValue?: boolean;
  intValue?: string | number;
  doubleValue?: number;
}

interface KeyValue {
  key: string;
  value: AnyValue;
}

interface OtlpSpan {
  traceId: string;
  spanId: string;
  name: string;
  kind?: number;
  status?: { code?: number; message?: string };
  attributes?: KeyValue[];
  events?: unknown[];
  links?: unknown[];
}

interface OtlpExport {
  resourceSpans?: {
    resource?: { attributes?: KeyValue[] };
    scopeSpans: { spans: OtlpSpan[] }[];
  }[];
  resourceMetrics?: unknown[];
  resourceLogs?: unknown[];
}

const SPAN_KINDS: Readonly<Record<number, string>> = {
  0: "internal",
  1: "internal",
  2: "server",
  3: "client",
  4: "producer",
  5: "consumer",
};

const STATUS_CODES: Readonly<Record<number, string>> = {
  0: "unset",
  1: "ok",
  2: "error",
};

export function otlpCaptureToSamples(
  text: string,
  source: string,
): SampleCapture {
  const samples: Record<string, unknown>[] = [];
  const unsupported = new Set<string>();
  for (const [index, line] of text.split("\n").entries()) {
    if (line.trim() !== "") {
      samples.push(...samplesOfLine(line, index + 1, source, unsupported));
    }
  }
  return { samples, unsupported: [...unsupported] };
}

const EXPORT_HINT =
  "Write the capture as one OTLP/JSON export per line, as the OpenTelemetry Collector file exporter does.";

function samplesOfLine(
  line: string,
  lineNumber: number,
  source: string,
  unsupported: Set<string>,
): Record<string, unknown>[] {
  let exported: unknown;
  try {
    exported = JSON.parse(line);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    throw new Error(
      `Line ${lineNumber} of ${source} is not JSON. ${EXPORT_HINT}`,
    );
  }
  try {
    if (typeof exported !== "object" || exported === null) {
      throw new TypeError(`${typeof exported} is not an export`);
    }
    return samplesOf(exported as OtlpExport, source, unsupported);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new Error(
      `Line ${lineNumber} of ${source} is not an OTLP/JSON export. ${EXPORT_HINT}`,
    );
  }
}

function samplesOf(
  exported: OtlpExport,
  source: string,
  unsupported: Set<string>,
): Record<string, unknown>[] {
  const samples: Record<string, unknown>[] = [];
  for (const block of exported.resourceSpans ?? []) {
    samples.push(resourceSample(block.resource, unsupported));
    for (const scope of block.scopeSpans) {
      for (const span of scope.spans) {
        samples.push(spanSample(span, source, unsupported));
      }
    }
  }
  noteIfPresent(exported.resourceMetrics, "metric", unsupported);
  noteIfPresent(exported.resourceLogs, "log record", unsupported);
  return samples;
}

function noteIfPresent(
  items: unknown[] | undefined,
  label: string,
  unsupported: Set<string>,
): void {
  if ((items ?? []).length > 0) {
    unsupported.add(label);
  }
}

function resourceSample(
  resource: { attributes?: KeyValue[] } | undefined,
  unsupported: Set<string>,
): Record<string, unknown> {
  return {
    resource: { attributes: attributesOf(resource?.attributes, unsupported) },
  };
}

function spanSample(
  span: OtlpSpan,
  source: string,
  unsupported: Set<string>,
): Record<string, unknown> {
  noteIfPresent(span.events, "span event", unsupported);
  noteIfPresent(span.links, "span link", unsupported);
  return {
    span: {
      name: span.name,
      kind: nameOf(SPAN_KINDS, span.kind ?? 0, "span kind", source),
      status: {
        code: nameOf(
          STATUS_CODES,
          span.status?.code ?? 0,
          "status code",
          source,
        ),
        message: span.status?.message ?? "",
      },
      attributes: attributesOf(span.attributes, unsupported),
      span_id: span.spanId,
      trace_id: span.traceId,
      span_events: [],
      span_links: [],
    },
  };
}

function nameOf(
  table: Readonly<Record<number, string>>,
  value: number,
  label: string,
  source: string,
): string {
  const name = table[value];
  if (name === undefined) {
    throw new Error(
      `${label} ${value} is not an OTLP ${label} in ${source}. Correct the capture, then run again.`,
    );
  }
  return name;
}

function attributesOf(
  entries: KeyValue[] | undefined,
  unsupported: Set<string>,
): { name: string; value: Scalar }[] {
  const attributes: { name: string; value: Scalar }[] = [];
  for (const entry of entries ?? []) {
    const value = scalarOf(entry.value);
    if (value === undefined) {
      unsupported.add(
        `attribute with ${Object.keys(entry.value)[0] ?? "empty value"}`,
      );
    } else {
      attributes.push({ name: entry.key, value });
    }
  }
  return attributes;
}

function scalarOf(value: AnyValue): Scalar | undefined {
  if (value.stringValue !== undefined) {
    return value.stringValue;
  }
  if (value.boolValue !== undefined) {
    return value.boolValue;
  }
  if (value.intValue !== undefined) {
    return Number(value.intValue);
  }
  return value.doubleValue;
}
