package dev.kore.agentruntime.substrate

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EgressPolicyTest {
    @Test
    fun `refuses a wildcard, a port, an address and a line that is no host name, and says what to write`() {
        val refused = listOf("*", "*.claude.ai", "claude.ai:443", "claude.ai 80", "https://claude.ai", "10.0.0.1", "localhost")

        for (line in refused) {
            val hosts = listOf("claude.ai", line)
            val failed = assertThrows(IllegalArgumentException::class.java, { EgressPolicy(hosts) }, line)

            assertTrue("sandbox-egress-hosts.txt" in failed.message.orEmpty(), failed.message)
            assertTrue("one full host name on each line" in failed.message.orEmpty(), failed.message)
        }
    }

    @Test
    fun `refuses an empty list, so no agent sandbox starts with nothing to hold it to`() {
        val failed = assertThrows(IllegalArgumentException::class.java) { EgressPolicy(emptyList()) }

        assertTrue("names no host" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `the list that the service holds gives its four hosts on port 443 only`() {
        val hosts = """["api.anthropic.com","claude.ai","platform.claude.com","downloads.claude.ai"]"""

        assertEquals(
            """{"metadata":{"atespace":"trial-space","name":"default"},""" +
                """"rules":[{"tlsPassthrough":{"hostnames":$hosts,"ports":{"numbers":[443]}}}]}""",
            EgressPolicy.listed().manifest("trial-space"),
        )
    }
}
