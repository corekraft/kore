package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

private val START: Instant = Instant.parse("2026-12-22T10:00:00Z")

private class MovableClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneId.of("UTC")

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

class WorkerIdentityTest {
    private val clock = MovableClock(START)
    private val logLines = mutableListOf<String>()
    private var nextId = 0
    private val approved = mapOf(
        "acme" to SuborgApprovals(egress = setOf("api.example.com", "cdn.example.com"), secrets = setOf("github-token")),
    )

    private fun service(approvals: Map<String, SuborgApprovals> = approved) =
        WorkerIdentityService(
            clock = clock,
            approvals = approvals,
            newId = { "wid-${++nextId}" },
            log = { logLines += it },
        )

    private fun request(
        sandboxId: String = "sandbox-1",
        egress: Set<String> = setOf("api.example.com"),
        secrets: Set<String> = setOf("github-token"),
        expiresAt: Instant = START.plus(Duration.ofHours(2)),
    ) = WorkerIdentityRequest(
        sandboxId = sandboxId,
        suborg = "acme",
        product = "kore",
        lane = "lane-a",
        idea = "idea-1",
        requestedBy = "agent-7",
        egress = egress,
        secrets = secrets,
        expiresAt = expiresAt,
    )

    @Test
    fun `issue grants exactly the asked names`() {
        val identity = service().issue(request()).identity

        assertEquals(setOf("api.example.com"), identity.request.egress)
        assertEquals(setOf("github-token"), identity.request.secrets)
    }

    @Test
    fun `a name that is not approved for the suborg refuses the whole request and names it`() {
        val service = service()
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(egress = setOf("api.example.com", "evil.example.com")))
        }

        assertEquals(RefusalCode.GRANT_NOT_APPROVED, refusal.code)
        assertTrue(refusal.message!!.contains("evil.example.com"), refusal.message)
        assertNull(service.read("wid-1"))
        assertTrue(service.issue(request()).created, "the refused request must leave the sandbox id free")
    }

    @Test
    fun `a repeat returns the same identity and a different body is refused`() {
        val service = service()
        val first = service.issue(request())
        val repeat = service.issue(request())

        assertTrue(first.created)
        assertFalse(repeat.created)
        assertEquals(first.identity.workerIdentityId, repeat.identity.workerIdentityId)

        val different = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(egress = setOf("cdn.example.com")))
        }
        assertEquals(RefusalCode.SANDBOX_CONFLICT, different.code)
    }

    @Test
    fun `a revoked sandbox id gets no new identity and revoke is safe to repeat`() {
        val service = service()
        val identity = service.issue(request()).identity.workerIdentityId

        service.revoke(identity)
        service.revoke(identity)

        assertEquals(WorkerIdentityState.REVOKED, service.read(identity)!!.state)
        val refusal = assertThrows(WorkerIdentityRefused::class.java) { service.issue(request()) }
        assertEquals(RefusalCode.SANDBOX_ENDED, refusal.code)
        assertEquals(409, refusal.code.status)
    }

    @Test
    fun `an identity is expired after its end time and an end time over 24 hours is refused`() {
        val service = service()
        val identity = service.issue(request(expiresAt = START.plus(Duration.ofHours(1)))).identity.workerIdentityId

        assertEquals(WorkerIdentityState.ACTIVE, service.read(identity)!!.state)
        clock.now = START.plus(Duration.ofHours(1))
        assertEquals(WorkerIdentityState.EXPIRED, service.read(identity)!!.state)

        val tooLate = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(sandboxId = "sandbox-2", expiresAt = clock.now.plus(Duration.ofHours(24)).plusSeconds(1)))
        }
        assertEquals(RefusalCode.INVALID_EXPIRY, tooLate.code)
        assertEquals(400, tooLate.code.status)
    }

    @Test
    fun `a repeat of the same body after the end time gets the ended sandbox refusal`() {
        val service = service()
        val body = request(expiresAt = START.plus(Duration.ofHours(1)))
        service.issue(body)
        clock.now = START.plus(Duration.ofHours(1))

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { service.issue(body) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refusal.code)
    }

    @Test
    fun `the worker identity service is absent while the flag is off`() {
        val runner = ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })

        runner.run { context ->
            assertFalse(context.containsBean("workerIdentityService"))
        }
    }

    @Test
    fun `the worker identity service is present once the flag is on`() {
        val runner = ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })

        runner.withPropertyValues("grants.worker-identity.enabled=true").run { context ->
            assertTrue(context.containsBean("workerIdentityService"))
        }
    }
}
