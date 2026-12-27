package dev.kore.agentruntime.identity

import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WorkerIdentityFakeTest {
    private val identities = FakeWorkerIdentityPort(setOf("github", "model-key"))
    private val request = IdentityRequest(
        sandboxId = "sbx-1",
        suborg = "factory",
        product = "agent-runtime",
        lane = "sandboxes",
        idea = "agent-sandboxes",
        requestedBy = "agent-runtime-lead",
        egress = listOf("github"),
        secrets = listOf("model-key"),
        expiresAt = Instant.parse("2026-12-22T12:00:00Z"),
    )

    @Test
    fun `the identity fake refuses a grant that nobody approved and names it`() {
        listOf(
            request.copy(egress = listOf("github", "package-mirror")),
            request.copy(secrets = listOf("package-mirror")),
        ).forEach {
            val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, identities.issue(it))

            assertEquals("GRANT_NOT_APPROVED", refused.code)
            assertTrue("`package-mirror`" in refused.message, refused.message)
        }
    }

    @Test
    fun `a repeat of issue gives one worker identity, and a second revoke does nothing`() {
        val issued = assertInstanceOf(IdentityAnswer.Issued::class.java, identities.issue(request))
        assertEquals(issued, identities.issue(request))
        assertEquals(listOf("github"), issued.egress)
        assertEquals(listOf("model-key"), issued.secrets)
        assertEquals(request.expiresAt, issued.expiresAt)
        assertTrue(identities.isActive(issued.workerIdentityId))

        val other = identities.issue(request.copy(secrets = emptyList()))
        assertInstanceOf(IdentityAnswer.Refused::class.java, other)

        repeat(2) { identities.revoke(issued.workerIdentityId) }

        val late = assertInstanceOf(IdentityAnswer.Refused::class.java, identities.issue(request))
        assertTrue("new sandbox id" in late.message, late.message)
        assertFalse(identities.isActive(issued.workerIdentityId))
    }
}
