package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class SlotRequestTest {
    @Test
    fun `accepts a whole total of zero or more, a reason and the version it starts from`() {
        val request = parseSetSlots("""{"total":4,"reason":"owner sets four","version":0}""")

        assertThat(request).isEqualTo(SetSlotsRequest(total = 4, reason = "owner sets four", version = 0))
    }

    @Test
    fun `refuses a total of minus one with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":-1,"reason":"r","version":0}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("total")
    }

    @Test
    fun `refuses a total of one and a half with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":1.5,"reason":"r","version":0}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a total written as text with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":"4","reason":"r","version":0}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `accepts a total of zero`() {
        val request = parseSetSlots("""{"total":0,"reason":"pause slots","version":0}""")

        assertThat(request.total).isZero()
    }

    @Test
    fun `refuses a body with no reason with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":4,"version":0}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("reason")
    }

    @Test
    fun `refuses a body with no version with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":4,"reason":"r"}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("version")
    }

    @Test
    fun `names GET slots and version zero in the refusal of a missing version`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":4,"reason":"r"}""") }

        assertThat(refusal.error.next).contains("GET /slots").contains("version 0")
    }

    @Test
    fun `refuses a version of minus one with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":4,"reason":"r","version":-1}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a reason of more than 200 characters with the code reason-invalid`() {
        val refusal =
            assertThrows<SlotRefused> {
                parseSetSlots("""{"total":4,"reason":"${"x".repeat(201)}","version":0}""")
            }

        assertThat(refusal.error.code).isEqualTo("reason-invalid")
    }

    @Test
    fun `refuses a reason with a joined token with the code reason-refused, without echoing the token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val refusal =
            assertThrows<SlotRefused> {
                parseSetSlots("""{"total":4,"reason":"use $token","version":0}""")
            }

        assertThat(refusal.error.code).isEqualTo("reason-refused")
        assertThat(refusal.error.message).doesNotContain(token)
    }

    @Test
    fun `refuses a call with no body with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots(null) }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a body that is not JSON with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("""{"total":4""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a body that is not a JSON object with the code bad-request`() {
        val refusal = assertThrows<SlotRefused> { parseSetSlots("[4]") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }
}
