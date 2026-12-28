package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

private val SANDBOX_START: Instant = Instant.parse("2026-12-22T10:00:00Z")

private class SandboxClock(private val now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneId.of("UTC")

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

class WorkerIdentitySandboxTest {
    private val agent7 = WorkerCaller(azp = "agent-7", suborg = "acme")
    private val reader = WorkerReader(azp = "sandbox-reader")
    private val service = WorkerIdentityService(
        clock = SandboxClock(SANDBOX_START),
        approvals = { mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token"))) },
        issuingClients = setOf("agent-7"),
        newId = { "wid-sandbox" },
        generation = 1L,
        log = {},
        sandboxReadingClients = setOf("sandbox-reader"),
    )

    private fun issue(sandboxId: String): WorkerIdentity = service.issue(
        agent7,
        WorkerIdentityRequest(
            sandboxId = sandboxId,
            suborg = "acme",
            product = "kore",
            lane = "lane-a",
            idea = "idea-1",
            requestedBy = "agent-7",
            egress = setOf("api-example"),
            secrets = setOf("github-token"),
            expiresAt = SANDBOX_START.plus(Duration.ofHours(2)),
        ),
    ).identity

    @Test
    fun `finds the worker identity of a sandbox`() {
        val identity = issue("sandbox-1")

        val view = service.readBySandbox(reader, "sandbox-1")

        assertEquals(identity.workerIdentityId, view?.identity?.workerIdentityId)
        assertEquals(WorkerIdentityState.ACTIVE, view?.state)
    }

    @Test
    fun `gives nothing for an unknown sandbox`() {
        issue("sandbox-1")

        assertNull(service.readBySandbox(reader, "sandbox-unknown"))
    }

    @Test
    fun `gives the state revoked after a revoke`() {
        val identity = issue("sandbox-1")

        service.revoke(agent7, identity.workerIdentityId)

        assertEquals(WorkerIdentityState.REVOKED, service.readBySandbox(reader, "sandbox-1")?.state)
    }
}
