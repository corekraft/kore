package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class WeightRequestTest {
    @Test
    fun `accepts a whole weight of zero with a reason`() {
        val request = parseSetWeight("""{"weight":0,"reason":"pause alpha"}""")

        assertThat(request).isEqualTo(SetWeightRequest(weight = 0, reason = "pause alpha"))
    }

    @Test
    fun `refuses a weight of minus one with the code weight-invalid`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":-1,"reason":"r"}""") }

        assertThat(refusal.error.code).isEqualTo("weight-invalid")
    }

    @Test
    fun `refuses a weight of one and a half with the code weight-invalid`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":1.5,"reason":"r"}""") }

        assertThat(refusal.error.code).isEqualTo("weight-invalid")
    }

    @Test
    fun `refuses a weight written as text with the code weight-invalid`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":"3","reason":"r"}""") }

        assertThat(refusal.error.code).isEqualTo("weight-invalid")
    }

    @Test
    fun `refuses a body with no weight with the code weight-invalid`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"reason":"r"}""") }

        assertThat(refusal.error.code).isEqualTo("weight-invalid")
    }

    @Test
    fun `refuses a body with no reason with the code bad-request`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":3}""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a body that is not JSON with the code bad-request`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":""") }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `refuses a call with no body with the code bad-request`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight(null) }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `names the field to fix and the next step in a weight refusal`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":1.5,"reason":"r"}""") }

        assertThat(refusal.error.message).contains("weight")
        assertThat(refusal.error.next).contains("whole number")
    }

    @Test
    fun `refuses a reason of more than 200 characters with the code reason-invalid`() {
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":3,"reason":"${"x".repeat(201)}"}""") }

        assertThat(refusal.error.code).isEqualTo("reason-invalid")
    }

    @Test
    fun `refuses a reason with a joined token with the code reason-refused, without echoing the token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val refusal = assertThrows<WeightRefused> { parseSetWeight("""{"weight":3,"reason":"use $token"}""") }

        assertThat(refusal.error.code).isEqualTo("reason-refused")
        assertThat(refusal.error.message).doesNotContain(token)
    }
}
