package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import dev.kore.grants.persistence.TestDatabase
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import javax.sql.DataSource

private val START: Instant = Instant.parse("2026-12-22T10:00:00Z")
private const val REALM_ISSUER = "https://keycloak.example/realms/platform"
private const val REALM_KEYS = "https://keycloak.example/realms/platform/protocol/openid-connect/certs"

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
    private val agent7 = WorkerCaller(azp = "agent-7", suborg = "acme")
    private val agent9OfBeta = WorkerCaller(azp = "agent-9", suborg = "beta")
    private val reader = WorkerReader(azp = "sandbox-reader")

    private fun service(
        current: Map<String, SuborgApprovals> = approved,
        generation: Long = 1L,
        store: WorkerIdentityStore = InMemoryWorkerIdentityStore(),
        readers: Set<String> = setOf("sandbox-reader"),
    ) =
        WorkerIdentityService(
            clock = clock,
            approvals = { current },
            issuingClients = setOf("agent-7", "agent-9"),
            newId = { "wid-${++nextId}" },
            log = { logLines += it },
            generation = generation,
            store = store,
            sandboxReadingClients = readers,
        )

    private fun request(
        sandboxId: String = "sandbox-1",
        egress: Set<String> = setOf("api-example"),
        secrets: Set<String> = setOf("github-token"),
        expiresAt: Instant = START.plus(Duration.ofHours(2)),
        requestedBy: String = "agent-7",
    ) = WorkerIdentityRequest(
        sandboxId = sandboxId,
        suborg = "acme",
        product = "kore",
        lane = "lane-a",
        idea = "idea-1",
        requestedBy = requestedBy,
        egress = egress,
        secrets = secrets,
        expiresAt = expiresAt,
    )

    @Test
    fun `issue grants exactly the asked names`() {
        val identity = service().issue(agent7, request()).identity

        assertEquals(setOf("api-example"), identity.request.egress)
        assertEquals(setOf("github-token"), identity.request.secrets)
    }

    @Test
    fun `a name that is not approved for the suborg refuses the whole request and names it`() {
        val service = service()
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(egress = setOf("api-example", "evil-example")))
        }

        assertEquals(RefusalCode.GRANT_NOT_APPROVED, refusal.code)
        assertTrue(refusal.message!!.contains("evil-example"), refusal.message)
        assertNull(service.read(agent7, "wid-1"))
        assertTrue(service.issue(agent7, request()).created, "the refused request must leave the sandbox id free")
    }

    @Test
    fun `a repeat returns the same identity and a different body is refused`() {
        val service = service()
        val first = service.issue(agent7, request())
        val repeat = service.issue(agent7, request())

        assertTrue(first.created)
        assertFalse(repeat.created)
        assertEquals(first.identity.workerIdentityId, repeat.identity.workerIdentityId)

        val different = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(egress = setOf("cdn-example")))
        }
        assertEquals(RefusalCode.SANDBOX_CONFLICT, different.code)
    }

    @Test
    fun `refuses a sandbox id that another suborg holds and keeps the first identity`() {
        val service = service(approved + ("beta" to approved.getValue("acme")))
        val first = service.issue(agent7, request()).identity

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent9OfBeta, request(requestedBy = "agent-9").copy(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
        assertEquals(first, service.readBySandbox(reader, "sandbox-1")!!.identity)
    }

    @Test
    fun `a sandbox id that another suborg holds is a conflict even when its identity is revoked`() {
        val service = service(approved + ("beta" to approved.getValue("acme")))
        val identity = service.issue(agent7, request()).identity.workerIdentityId
        service.revoke(agent7, identity)

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent9OfBeta, request(requestedBy = "agent-9").copy(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
    }

    @Test
    fun `a revoked sandbox id gets no new identity and revoke is safe to repeat`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        service.revoke(agent7, identity)
        service.revoke(agent7, identity)

        assertEquals(WorkerIdentityState.REVOKED, service.read(agent7, identity)!!.state)
        val refusal = assertThrows(WorkerIdentityRefused::class.java) { service.issue(agent7, request()) }
        assertEquals(RefusalCode.SANDBOX_ENDED, refusal.code)
        assertEquals(409, refusal.code.status)
    }

    @Test
    fun `an identity is expired after its end time and an end time over 24 hours is refused`() {
        val service = service()
        val identity = service.issue(agent7, request(expiresAt = START.plus(Duration.ofHours(1)))).identity.workerIdentityId

        assertEquals(WorkerIdentityState.ACTIVE, service.read(agent7, identity)!!.state)
        clock.now = START.plus(Duration.ofHours(1))
        assertEquals(WorkerIdentityState.EXPIRED, service.read(agent7, identity)!!.state)

        val tooLate = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(sandboxId = "sandbox-2", expiresAt = clock.now.plus(Duration.ofHours(24)).plusSeconds(1)))
        }
        assertEquals(RefusalCode.INVALID_EXPIRY, tooLate.code)
        assertEquals(400, tooLate.code.status)
    }

    @Test
    fun `an unapproved secret name refuses the whole request, and a name approved for another suborg does too`() {
        val service = service(approved + ("beta" to SuborgApprovals(secrets = setOf("deploy-key"))))

        val unapproved = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(secrets = setOf("github-token", "other-token")))
        }
        assertEquals(RefusalCode.GRANT_NOT_APPROVED, unapproved.code)
        assertTrue(unapproved.message!!.contains("other-token"), unapproved.message)

        val otherSuborg = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(secrets = setOf("deploy-key")))
        }
        assertEquals(RefusalCode.GRANT_NOT_APPROVED, otherSuborg.code)
        assertTrue(otherSuborg.message!!.contains("deploy-key"), otherSuborg.message)

        assertNull(service.read(agent7, "wid-1"))
    }

    @Test
    fun `a repeat of the same body after the end time gets the ended sandbox refusal`() {
        val service = service()
        val body = request(expiresAt = START.plus(Duration.ofHours(1)))
        service.issue(agent7, body)
        clock.now = START.plus(Duration.ofHours(1))

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { service.issue(agent7, body) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refusal.code)
    }

    @Test
    fun `an end time at or before now is refused and leaves the sandbox id free`() {
        val service = service()

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(expiresAt = clock.now))
        }

        assertEquals(RefusalCode.INVALID_EXPIRY, refusal.code)
        assertTrue(service.issue(agent7, request()).created)
    }

    @Test
    fun `refuses a blank sandbox id without repeating it`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().issue(agent7, request(sandboxId = "   "))
        }

        assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
        assertFalse(refusal.message.orEmpty().contains("   "), refusal.message)
    }

    @Test
    fun `refuses a sandbox id with a control character and keeps it out of the message and the log`() {
        val service = service()

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(sandboxId = "sandbox-1\nworker identity issued forged"))
        }

        assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
        assertFalse(refusal.message.orEmpty().any { it.isISOControl() }, refusal.message)
        assertEquals(listOf("worker identity refused code=INVALID_SANDBOX_ID azp=agent-7"), logLines)
    }

    @Test
    fun `refuses a sandbox id with a line or paragraph separator and keeps it out of the message`() {
        val service = service()

        for (separator in listOf('\u2028', '\u2029')) {
            val refusal = assertThrows(WorkerIdentityRefused::class.java) {
                service.issue(agent7, request(sandboxId = "sandbox-1${separator}worker identity issued forged"))
            }

            assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
            assertFalse(refusal.message.orEmpty().contains(separator), refusal.message)
        }
    }

    @Test
    fun `each issue, refusal and revoke of a valid sandbox id writes one log line with its sandbox id and azp`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId
        assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(sandboxId = "sandbox-2", egress = setOf("evil-example")))
        }
        service.revoke(agent7, identity)

        assertEquals(
            listOf(
                "worker identity issued workerIdentityId=wid-1 sandboxId=sandbox-1 azp=agent-7",
                "worker identity refused sandboxId=sandbox-2 code=GRANT_NOT_APPROVED azp=agent-7",
                "worker identity revoked workerIdentityId=wid-1 sandboxId=sandbox-1 azp=agent-7",
            ),
            logLines,
        )
    }

    @Test
    fun `a client that is not on the issuing list is refused on issue, and the refusal names the client`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().issue(WorkerCaller(azp = "cdn-client", suborg = "acme"), request(requestedBy = "cdn-client"))
        }

        assertEquals(RefusalCode.CALLER_NOT_LISTED, refusal.code)
        assertEquals(403, refusal.code.status)
        assertTrue(refusal.message.orEmpty().contains("cdn-client"), refusal.message)
        assertEquals(listOf("worker identity refused sandboxId=sandbox-1 code=CALLER_NOT_LISTED azp=cdn-client"), logLines)
    }

    @Test
    fun `a body that names another requester than the caller is refused with 403`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().issue(agent7, request(requestedBy = "agent-9"))
        }

        assertEquals(RefusalCode.BODY_NOT_THE_CALLER, refusal.code)
        assertEquals(403, refusal.code.status)
    }

    @Test
    fun `a read of an identity of another suborg answers as an unknown id, and the identity stays active`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        assertNull(service.read(agent9OfBeta, identity))
        assertNull(service.read(agent9OfBeta, "wid-unknown"))
        assertEquals(WorkerIdentityState.ACTIVE, service.read(agent7, identity)!!.state)
    }

    @Test
    fun `a revoke of an identity of another suborg changes nothing and answers as an unknown id`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        service.revoke(agent9OfBeta, identity)
        service.revoke(agent9OfBeta, "wid-unknown")

        assertEquals(WorkerIdentityState.ACTIVE, service.read(agent7, identity)!!.state)
    }

    @Test
    fun `the log names the client, the identity and the true cause of a hidden identity`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        service.read(agent9OfBeta, identity)
        service.revoke(agent9OfBeta, identity)

        val lines = logLines.filter { it.contains(identity) && it.contains("azp=agent-9") && it.contains("another suborg") }
        assertEquals(2, lines.size, logLines.toString())
    }

    @Test
    fun `a revoke by a client that is not listed writes one log line, and a line break in the id does not reach it`() {
        val service = service()
        service.issue(agent7, request())
        logLines.clear()

        assertThrows(WorkerIdentityRefused::class.java) {
            service.revoke(WorkerCaller(azp = "cdn-client", suborg = "acme"), "wid-1\nforged line")
        }

        assertEquals(1, logLines.size, logLines.toString())
        assertFalse(logLines.single().contains("\n"), logLines.single())
        assertFalse(logLines.single().contains("forged line"), logLines.single())
    }

    @Test
    fun `only a listed client can revoke, and a refused revoke changes nothing`() {
        val service = service()
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.revoke(WorkerCaller(azp = "cdn-client", suborg = "acme"), identity)
        }

        assertEquals(RefusalCode.CALLER_NOT_LISTED, refusal.code)
        assertEquals(WorkerIdentityState.ACTIVE, service.read(agent7, identity)!!.state)
    }

    @Test
    fun `a withdrawn approval makes the identity revoked, and a new approval does not restore it`() {
        var current = approved
        val service = WorkerIdentityService(
            clock = clock,
            approvals = { current },
            issuingClients = setOf("agent-7"),
            newId = { "wid-1" },
            generation = 1L,
            log = { logLines += it },
        )
        val identity = service.issue(agent7, request()).identity.workerIdentityId

        current = emptyMap()
        assertEquals(WorkerIdentityState.REVOKED, service.read(agent7, identity)!!.state)

        current = approved
        assertEquals(WorkerIdentityState.REVOKED, service.read(agent7, identity)!!.state)
    }

    @Test
    fun `a repeat after a withdrawn approval is refused as an ended sandbox`() {
        var current = approved
        val service = WorkerIdentityService(
            clock = clock,
            approvals = { current },
            issuingClients = setOf("agent-7"),
            newId = { "wid-1" },
            generation = 1L,
            log = { logLines += it },
        )
        service.issue(agent7, request())
        current = emptyMap()

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { service.issue(agent7, request()) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refusal.code)
    }

    @Test
    fun `readBySandbox answers 503 in an older process and stores no revoke`() {
        val store = InMemoryWorkerIdentityStore()
        val newerApprovals = mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token", "deploy-key")))
        service(current = newerApprovals, generation = 2L, store = store)
            .issue(agent7, request(secrets = setOf("github-token", "deploy-key")))
        val older = service(generation = 1L, store = store)

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { older.readBySandbox(reader, "sandbox-1") }

        assertEquals(RefusalCode.APPROVALS_OUT_OF_DATE, refusal.code)
        assertEquals(503, refusal.code.status)
        assertTrue(refusal.code.retryable)
        assertNull(store.findBySandbox("sandbox-1")!!.revokedAt)
    }

    @Test
    fun `readBySandbox stores a revoke in a newer process and logs it with the azp of the reader`() {
        val store = InMemoryWorkerIdentityStore()
        service(generation = 1L, store = store).issue(agent7, request())
        val newer = service(current = emptyMap(), generation = 2L, store = store)

        val view = newer.readBySandbox(reader, "sandbox-1")

        assertEquals(WorkerIdentityState.REVOKED, view?.state)
        assertTrue(
            logLines.contains("worker identity revoked by a withdrawn approval workerIdentityId=wid-1 sandboxId=sandbox-1 azp=sandbox-reader"),
            logLines.toString(),
        )
    }

    @Test
    fun `readBySandbox refuses a client that is not on the reading list before it reads the sandbox id`() {
        val store = InMemoryWorkerIdentityStore()
        service(store = store).issue(agent7, request())
        val unlisted = service(store = store, readers = emptySet())

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { unlisted.readBySandbox(reader, "") }

        assertEquals(RefusalCode.READER_NOT_LISTED, refusal.code)
        assertTrue(refusal.message.orEmpty().contains("grants.worker-identity.sandbox-reading-clients"), refusal.message)
        assertTrue(logLines.any { it.contains("code=READER_NOT_LISTED azp=sandbox-reader") }, logLines.toString())
    }

    @Test
    fun `refuses a sandbox id with a control character`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().readBySandbox(reader, "sandbox\u0007-secret-probe")
        }

        assertEquals(RefusalCode.INVALID_SANDBOX_ID, refusal.code)
        assertTrue(logLines.none { it.contains("secret-probe") }, logLines.toString())
        assertTrue(logLines.any { it.contains("code=INVALID_SANDBOX_ID azp=sandbox-reader") }, logLines.toString())
    }

    @Test
    fun `readBySandbox gives the state expired at the end time of the identity`() {
        val store = InMemoryWorkerIdentityStore()
        service(store = store).issue(agent7, request(expiresAt = START.plus(Duration.ofHours(1))))

        clock.now = START.plus(Duration.ofHours(1))

        assertEquals(WorkerIdentityState.EXPIRED, service(store = store).readBySandbox(reader, "sandbox-1")?.state)
    }

    @Test
    fun `the reading list and the issuing list refuse to start with one client on both, and name both settings`() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })
            .withBean(DataSource::class.java, { TestDatabase.dataSource() })
            .withPropertyValues(
                "grants.worker-identity.enabled=true",
                "grants.worker-identity.issuing-clients=agent-7,agent-9",
                "grants.worker-identity.sandbox-reading-clients=agent-9,sandbox-reader",
                "grants.caller-tokens.issuer=$REALM_ISSUER",
                "grants.caller-tokens.jwk-set-uri=$REALM_KEYS",
            )
            .run { context ->
                val failure = checkNotNull(context.startupFailure) { "grants started with agent-9 on both lists" }
                val messages = generateSequence<Throwable>(failure) { it.cause }
                    .mapNotNull { it.message }
                    .joinToString("\n")
                assertTrue(messages.contains("grants.worker-identity.sandbox-reading-clients"), messages)
                assertTrue(messages.contains("grants.worker-identity.issuing-clients"), messages)
                assertTrue(messages.contains("agent-9"), messages)
            }
    }

    @Test
    fun `grants starts when the reading list names a client that is not on the issuing list`() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })
            .withBean(DataSource::class.java, { TestDatabase.dataSource() })
            .withPropertyValues(
                "grants.worker-identity.enabled=true",
                "grants.worker-identity.issuing-clients=agent-7",
                "grants.worker-identity.sandbox-reading-clients=sandbox-reader",
                "grants.caller-tokens.issuer=$REALM_ISSUER",
                "grants.caller-tokens.jwk-set-uri=$REALM_KEYS",
            )
            .run { context ->
                assertNull(context.startupFailure, "grants did not start with a reading client that is not issuing")
                assertTrue(context.containsBean("workerIdentityService"))
            }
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
    fun `grants starts with the flag on and the caller-token settings set`() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })
            .withBean(DataSource::class.java, { TestDatabase.dataSource() })
            .withPropertyValues(
                "grants.worker-identity.enabled=true",
                "grants.worker-identity.issuing-clients=agent-7",
                "grants.caller-check.enabled=true",
                "grants.caller-tokens.issuer=$REALM_ISSUER",
                "grants.caller-tokens.jwk-set-uri=$REALM_KEYS",
            )
            .run { context ->
                assertNull(context.startupFailure, "grants did not start with grants.worker-identity.enabled=true")
                assertTrue(context.containsBean("workerIdentityService"))
            }
    }

    @Test
    fun `grants refuses to start with the flag on and no issuer, and names the setting`() {
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityConfig::class.java)
            .withBean(Clock::class.java, { clock })
            .withBean(DataSource::class.java, { TestDatabase.dataSource() })
            .withPropertyValues(
                "grants.worker-identity.enabled=true",
                "grants.caller-check.enabled=true",
                "grants.caller-tokens.jwk-set-uri=$REALM_KEYS",
            )
            .run { context ->
                val failure = checkNotNull(context.startupFailure) { "grants started with no caller-token issuer" }
                val messages = generateSequence<Throwable>(failure) { it.cause }
                    .mapNotNull { it.message }
                    .joinToString("\n")
                assertTrue(messages.contains("grants.caller-tokens.issuer"), messages)
            }
    }

    @Test
    fun `a repeat that loses the insert race to another replica returns the winner's identity`() {
        val winner = WorkerIdentity("wid-winner", request(), issuedAt = START, issuedByGeneration = 1L)
        val service = WorkerIdentityService(
            clock = clock,
            approvals = { approved },
            issuingClients = setOf("agent-7"),
            newId = { "wid-loser" },
            generation = 1L,
            log = { logLines += it },
            store = RacingStore(winner),
        )

        val outcome = service.issue(agent7, request())

        assertEquals("wid-winner", outcome.identity.workerIdentityId)
        assertFalse(outcome.created)
    }

    @Test
    fun `a different body that loses the insert race to another replica is refused with the sandbox conflict`() {
        val winner = WorkerIdentity("wid-winner", request(), issuedAt = START, issuedByGeneration = 1L)
        val service = WorkerIdentityService(
            clock = clock,
            approvals = { approved },
            issuingClients = setOf("agent-7"),
            newId = { "wid-loser" },
            generation = 1L,
            log = { logLines += it },
            store = RacingStore(winner),
        )

        val refused = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(agent7, request(egress = setOf("cdn-example")))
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

    override fun nextGeneration(): Long = inner.nextGeneration()
}
