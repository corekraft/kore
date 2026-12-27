package dev.kore.lanes.admission

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class AdmissionRequestTest {
    private val fields = linkedMapOf(
        "suborg" to "\"factory\"",
        "product" to "\"lanes\"",
        "lane" to "\"routes\"",
        "cpuMillis" to "1000",
        "memoryMiB" to "1024",
        "services" to "[\"postgres\"]",
        "attempt" to "2",
    )

    private fun body(of: Map<String, String>): String =
        of.entries.joinToString(",", "{", "}") { "\"${it.key}\":${it.value}" }

    @Test
    fun `reads the whole shape and the attempt`() {
        assertThat(parseAdmitRequest(body(fields)))
            .isEqualTo(AdmitRequest("factory", "lanes", "routes", 1000, 1024, listOf("postgres"), attempt = 2))
    }

    @Test
    fun `refuses a body without one of the fields and names that field`() {
        fields.keys.forEach { name ->
            val refusal = assertThrows<AdmissionRefused> { parseAdmitRequest(body(fields - name)) }

            assertThat(refusal.error.code).isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("`$name`")
            assertThat(refusal.error.next).contains("`$name`")
        }
    }

    @Test
    fun `refuses a field of the wrong kind or value`() {
        listOf(
            "suborg" to "1",
            "product" to "\" \"",
            "lane" to "null",
            "cpuMillis" to "0",
            "cpuMillis" to "1.5",
            "memoryMiB" to "\"1024\"",
            "memoryMiB" to "3000000000",
            "services" to "\"postgres\"",
            "services" to "[1]",
            "attempt" to "0",
            "attempt" to "\"2\"",
            "attempt" to "2.5",
        ).forEach { (name, value) ->
            val refusal = assertThrows<AdmissionRefused> { parseAdmitRequest(body(fields + (name to value))) }

            assertThat(refusal.error.code).describedAs("$name=$value").isEqualTo("bad-request")
            assertThat(refusal.error.message).describedAs("$name=$value").contains("`$name`")
        }
    }

    @Test
    fun `refuses no body, text that is not JSON and a JSON array`() {
        listOf(null, "", "{", "[]").forEach { text ->
            val refusal = assertThrows<AdmissionRefused> { parseAdmitRequest(text) }

            assertThat(refusal.error.code).describedAs("body $text").isEqualTo("bad-request")
        }
    }
}
