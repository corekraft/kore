package dev.kore.flagger.metrics

import dev.kore.flagger.api.ApiTest
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.registry.otlp.OtlpConfig
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource

private const val OTLP_URL = "http://127.0.0.1:1/v1/metrics"

@TestPropertySource(
    properties = [
        "management.otlp.metrics.export.enabled=true",
        "management.otlp.metrics.export.url=$OTLP_URL",
        "management.otlp.metrics.export.step=1h",
    ],
)
class OtlpExportTest : ApiTest() {
    @Test
    fun `exports to the url of the OTLP property with both age gauges in the registry`() {
        assertEquals(OTLP_URL, context.getBean(OtlpConfig::class.java).url())

        val registry = context.getBean(MeterRegistry::class.java)
        assertNotNull(registry.find(RETURN_NOTICE_AGE_METRIC).gauge(), "No gauge named $RETURN_NOTICE_AGE_METRIC is in the MeterRegistry. Check that AgeGauges binds to it.")
        assertNotNull(registry.find(HOLD_AGE_METRIC).gauge(), "No gauge named $HOLD_AGE_METRIC is in the MeterRegistry. Check that AgeGauges binds to it.")
    }
}
