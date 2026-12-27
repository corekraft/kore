package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class DefaultAllowancePortTest {
    private val port = DefaultAllowancePort()

    @Test
    fun `refuses all gives with work-not-allowed code`() {
        val result = port.allowGive("sandbox-id", 123)

        assertThat(result).isInstanceOf(AllowanceResult.Refused::class.java)
        val refused = result as AllowanceResult.Refused
        assertThat(refused.code).isEqualTo("work-not-allowed")
    }

    @Test
    fun `refuses different sandbox ids`() {
        val result1 = port.allowGive("sandbox-1", 123)
        val result2 = port.allowGive("sandbox-2", 456)

        assertThat(result1).isInstanceOf(AllowanceResult.Refused::class.java)
        assertThat(result2).isInstanceOf(AllowanceResult.Refused::class.java)
    }
}
