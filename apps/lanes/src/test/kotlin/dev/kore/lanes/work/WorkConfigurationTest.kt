package dev.kore.lanes.work

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class WorkConfigurationTest {
    private val config = WorkConfiguration()

    @Test
    fun `creates an allowance port`() {
        val allowance = config.allowancePort()
        assertThat(allowance).isNotNull
    }

    @Test
    fun `default allowance refuses gives`() {
        val allowance = config.allowancePort()
        val result = allowance.allowGive("sandbox-id", 123)
        assertThat(result).isInstanceOf(AllowanceResult.Refused::class.java)
    }

    @Test
    fun `creates an agent-runtime port`() {
        val flags = object : FlagSource {
            override fun lookup(flag: String): String = "off"
        }
        val port = config.agentRuntimePort(flags)
        assertThat(port).isNotNull
    }

    @Test
    fun `creates a work service`() {
        val flags = object : FlagSource {
            override fun lookup(flag: String): String = "off"
        }
        val allowance = config.allowancePort()
        val port = config.agentRuntimePort(flags)
        val service = config.workService(allowance, port)
        assertThat(service).isNotNull
    }
}
