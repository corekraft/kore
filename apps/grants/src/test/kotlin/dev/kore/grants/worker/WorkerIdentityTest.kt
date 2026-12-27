package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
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
        "acme" to SuborgApprovals(egress = setOf("api-example", "cdn-example"), secrets = setOf("github-token")),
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
        egress: Set<String> = setOf("api-example"),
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

        assertEquals(setOf("api-example"), identity.request.egress)
        assertEquals(setOf("github-token"), identity.request.secrets)
    }

    @Test
    fun `a name that is not approved for the suborg refuses the whole request and names it`() {
        val service = service()
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(egress = setOf("api-example", "evil-example")))
        }

        assertEquals(RefusalCode.GRANT_NOT_APPROVED, refusal.code)
        assertTrue(refusal.message!!.contains("evil-example"), refusal.message)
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
            service.issue(request(egress = setOf("cdn-example")))
        }
        assertEquals(RefusalCode.SANDBOX_CONFLICT, different.code)
    }

    @Test
    fun `refuses a sandbox id that another suborg holds and keeps the first identity`() {
        val service = service(approved + ("beta" to approved.getValue("acme")))
        val first = service.issue(request()).identity

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request().copy(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
        assertEquals(first, service.readBySandbox("sandbox-1")!!.identity)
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
    fun `an unapproved secret name refuses the whole request, and a name approved for another suborg does too`() {
        val service = service(approved + ("beta" to SuborgApprovals(secrets = setOf("deploy-key"))))

        val unapproved = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(secrets = setOf("github-token", "other-token")))
        }
        assertEquals(RefusalCode.GRANT_NOT_APPROVED, unapproved.code)
        assertTrue(unapproved.message!!.contains("other-token"), unapproved.message)

        val otherSuborg = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(secrets = setOf("deploy-key")))
        }
        assertEquals(RefusalCode.GRANT_NOT_APPROVED, otherSuborg.code)
        assertTrue(otherSuborg.message!!.contains("deploy-key"), otherSuborg.message)

        assertNull(service.read("wid-1"))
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
    fun `an end time at or before now is refused and leaves the sandbox id free`() {
        val service = service()

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(expiresAt = clock.now))
        }

        assertEquals(RefusalCode.INVALID_EXPIRY, refusal.code)
        assertTrue(service.issue(request()).created)
    }

    @Test
    fun `refuses a blank sandbox id without repeating it`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().issue(request(sandboxId = "   "))
        }

        assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
        assertFalse(refusal.message.orEmpty().contains("   "), refusal.message)
    }

    @Test
    fun `refuses a sandbox id with a control character and keeps it out of the message and the log`() {
        val service = service()

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(sandboxId = "sandbox-1\nworker identity issued forged"))
        }

        assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
        assertFalse(refusal.message.orEmpty().any { it.isISOControl() }, refusal.message)
        assertEquals(listOf("worker identity refused code=INVALID_SANDBOX_ID"), logLines)
    }

    @Test
    fun `each issue, refusal and revoke of a valid sandbox id writes one log line with its sandbox id`() {
        val service = service()
        val identity = service.issue(request()).identity.workerIdentityId
        assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(sandboxId = "sandbox-2", egress = setOf("evil-example")))
        }
        service.revoke(identity)

        assertEquals(
            listOf(
                "worker identity issued workerIdentityId=wid-1 sandboxId=sandbox-1",
                "worker identity refused sandboxId=sandbox-2 code=GRANT_NOT_APPROVED",
                "worker identity revoked workerIdentityId=wid-1 sandboxId=sandbox-1",
            ),
            logLines,
        )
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
    fun `grants refuses to start while the flag is on and names the ticket that lifts the refusal`() {
        val runner = ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })

        runner.withPropertyValues("grants.worker-identity.enabled=true").run { context ->
            val failure = context.startupFailure
            assertNotNull(failure, "grants started with grants.worker-identity.enabled=true")
            val messages = generateSequence<Throwable>(failure) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")
            assertTrue(messages.contains("grants.worker-identity.enabled"), messages)
            assertTrue(
                messages.contains("https://github.com/corekraft/kore/issues/8504"),
                messages,
            )
            assertTrue(
                messages.contains("https://github.com/corekraft/kore/issues/8376"),
                messages,
            )
        }
    }

    @Test
    fun `a repeat that loses the insert race to another replica returns the winner's identity`() {
        val winner = WorkerIdentity("wid-winner", request(), issuedAt = START)
        val service = WorkerIdentityService(
            clock = clock,
            approvals = approved,
            newId = { "wid-loser" },
            log = { logLines += it },
            store = RacingStore(winner),
        )

        val outcome = service.issue(request())

        assertEquals("wid-winner", outcome.identity.workerIdentityId)
        assertFalse(outcome.created)
    }

    @Test
    fun `a different body that loses the insert race to another replica is refused with the sandbox conflict`() {
        val winner = WorkerIdentity("wid-winner", request(), issuedAt = START)
        val service = WorkerIdentityService(
            clock = clock,
            approvals = approved,
            newId = { "wid-loser" },
            log = { logLines += it },
            store = RacingStore(winner),
        )

        val refused = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request(egress = setOf("cdn-example")))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refused.code)
    }
}

private class RacingStore(winner: WorkerIdentity) : WorkerIdentityStore {
    private val inner = InMemoryWorkerIdentityStore().apply { insertIfNoSandbox(winner) }
    private var firstLookupMisses = true

    override fun insertIfNoSandbox(identity: WorkerIdentity): Boolean = inner.insertIfNoSandbox(identity)

    override fun findBySandbox(sandboxId: String): WorkerIdentity? {
        if (firstLookupMisses) {
            firstLookupMisses = false
            return null
        }
        return inner.findBySandbox(sandboxId)
    }

    override fun findById(workerIdentityId: String): WorkerIdentity? = inner.findById(workerIdentityId)

    override fun revoke(workerIdentityId: String, at: Instant) = inner.revoke(workerIdentityId, at)
}
