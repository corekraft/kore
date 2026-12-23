package dev.kore.agentruntime.substrate

import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EgressPolicyTest {
    @Test
    fun `refuses a wildcard, a port, an address and a line that is no host name, and says what to write`() {
        val refused = listOf("*", "*.claude.ai", "claude.ai:443", "claude.ai 80", "https://claude.ai", "10.0.0.1", "localhost")

        for (line in refused) {
            val failed = assertThrows(IllegalArgumentException::class.java, { EgressPolicy(listOf("claude.ai", line)) }, line)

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
    fun `reads the list that the service holds, and gives port 443 only`() {
        val manifest = EgressPolicy.listed().manifest("trial-space")

        assertTrue(""""ports":{"numbers":[443]}""" in manifest, manifest)
    }
}
