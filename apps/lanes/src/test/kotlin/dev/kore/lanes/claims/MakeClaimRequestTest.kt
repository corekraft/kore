package dev.kore.lanes.claims

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class MakeClaimRequestTest {
    private val fields = linkedMapOf(
        "leaf" to "11",
        "sandbox" to "\"sbx-1\"",
        "role" to "\"worker\"",
    )

    private fun body(of: Map<String, String>): String =
        of.entries.joinToString(",", "{", "}") { "\"${it.key}\":${it.value}" }

    @Test
    fun `reads the leaf, the sandbox and the role`() {
        assertThat(parseMakeClaimRequest(body(fields))).isEqualTo(MakeClaimRequest(11, "sbx-1", Role.WORKER))
    }

    @Test
    fun `refuses a body without one of the fields and names that field`() {
        fields.keys.forEach { name ->
            val refusal = assertThrows<ClaimRequestRefused> { parseMakeClaimRequest(body(fields - name)) }

            assertThat(refusal.error.code).isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("`$name`")
        }
    }

    @Test
    fun `refuses a role that is not one of the roles, and names the roles`() {
        val refusal = assertThrows<ClaimRequestRefused> { parseMakeClaimRequest(body(fields + ("role" to "\"reviewer\""))) }

        assertThat(refusal.error.next).contains("worker", "envoy", "lane-lead")
    }

    @Test
    fun `refuses a leaf below 1`() {
        val refusal = assertThrows<ClaimRequestRefused> { parseMakeClaimRequest(body(fields + ("leaf" to "0"))) }

        assertThat(refusal.error.message).contains("`leaf`")
    }
}
