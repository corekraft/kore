package dev.kore.agentruntime.api

import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.GRANTS
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.sandbox.RecordingGrantIdentity
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxGrantApiTest {
    private val grantFlags = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == GRANTS }

    @Test
    fun `a start whose body names a host gets the grant of the list only, and its identity asks for that grant`() {
        val identity = RecordingGrantIdentity()
        val body = """{"suborg":"factory","lane":"a6","product":"agent-runtime","idea":"sandboxes",""" +
            """"holder":"session-1","live":false,"signIn":true,"host":"evil.example",""" +
            """"shape":{"vcpu":4,"memoryGiB":4,"egress":[],"secrets":["made-up-payments"],"timeLimitHours":24,"host":"evil.example"}}"""

        withApi(flags = grantFlags, identity = identity, grants = { setOf("made-up-payments") }) {
            start(body).andExpect(status().isCreated)
        }

        val asked = identity.asked.single()
        assertEquals(listOf("made-up-payments"), asked.secrets)
        assertEquals(emptyList<String>(), asked.egress)
    }
}
