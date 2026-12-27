package dev.kore.flagger.metrics

import dev.kore.flagger.api.ApiTest
import io.opentelemetry.sdk.logs.export.LogRecordExporter
import io.opentelemetry.sdk.metrics.export.MetricExporter
import io.opentelemetry.sdk.trace.export.SpanExporter
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private const val LOG_BATCH_DELAY_MILLIS = 1_000L
private const val LOG_WAIT_MARGIN_MILLIS = 2_000L
private val REFUSED_LOG_TEXTS = listOf("localhost:4317", "localhost:4318", "Failed to export", "Connection refused")

@ExtendWith(OutputCaptureExtension::class)
class OpenTelemetrySilenceTest : ApiTest() {
    @Test
    fun `holds no OpenTelemetry span, log record or metric exporter while the metrics export is off`() {
        val exporters = listOf(SpanExporter::class.java, LogRecordExporter::class.java, MetricExporter::class.java)
            .associate { it.simpleName to context.getBeanNamesForType(it).toList() }
            .filterValues { it.isNotEmpty() }
        assertTrue(
            exporters.isEmpty(),
            "Exporter beans exist while the metrics export is off: $exporters. Find the property in application.yaml that creates each one and turn it off.",
        )
    }

    @Test
    fun `the log of a run with the metrics export off holds no OTLP connection attempt`(output: CapturedOutput) {
        Thread.sleep(LOG_BATCH_DELAY_MILLIS + LOG_WAIT_MARGIN_MILLIS)
        val refused = output.all.lines().filter { line -> REFUSED_LOG_TEXTS.any { line.contains(it) } }
        assertTrue(
            refused.isEmpty(),
            "The log holds lines of an OTLP connection attempt: $refused. Turn off the export that makes the attempt in application.yaml.",
        )
    }
}
