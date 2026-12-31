package dev.kore.grants.worker

import dev.kore.grants.persistence.JdbiWorkerIdentityStore
import dev.kore.grants.persistence.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

private val START: Instant = Instant.parse("2026-12-22T10:00:00Z")

private class FixedClock(private val now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneId.of("UTC")

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

class WorkerIdentityDatabaseTest {
    private val approved = mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")))
    private val withDeployKey = mapOf(
        "acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token", "deploy-key")),
    )
    private val agent7 = WorkerCaller(azp = "agent-7", suborg = "acme")

    @BeforeEach
    fun emptyTable() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE worker_identities") }
        }
    }

    private fun store() = JdbiWorkerIdentityStore(TestDatabase.jdbi())

    private fun process(current: Map<String, SuborgApprovals> = approved, now: Instant = START): WorkerIdentityService =
        WorkerIdentityService(
            clock = FixedClock(now),
            approvals = { current },
            issuingClients = setOf("agent-7"),
            newId = { "wid-${UUID.randomUUID()}" },
            log = {},
            generation = store().nextGeneration(),
            store = store(),
            sandboxReadingClients = setOf("sandbox-reader"),
        )

    private fun request(
        sandboxId: String = "sandbox-1",
        expiresAt: Instant = START.plus(Duration.ofHours(2)),
        suborg: String = "acme",
        secrets: Set<String> = setOf("github-token"),
    ) = WorkerIdentityRequest(
        sandboxId = sandboxId,
        suborg = suborg,
        product = "kore",
        lane = "lane-a",
        idea = "idea-1",
        requestedBy = "agent-7",
        egress = setOf("api-example"),
        secrets = secrets,
        expiresAt = expiresAt,
    )

    @Test
    fun `a new service on the same database refuses a sandbox id that the first service revoked`() {
        val first = process()
        val identity = first.issue(agent7, request()).identity
        first.revoke(agent7, identity.workerIdentityId)

        val refused = assertThrows(WorkerIdentityRefused::class.java) { process().issue(agent7, request()) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refused.code)
        assertEquals(WorkerIdentityState.REVOKED, process().readBySandbox(WorkerReader(azp = "sandbox-reader"), "sandbox-1")?.state)
    }

    @Test
    fun `refuses a sandbox id that another suborg holds and keeps the first identity`() {
        val service = process(current = approved + ("beta" to approved.getValue("acme")))
        val first = service.issue(agent7, request()).identity

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(WorkerCaller(azp = "agent-7", suborg = "beta"), request(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
        assertEquals(first, service.readBySandbox(WorkerReader(azp = "sandbox-reader"), "sandbox-1")!!.identity)
    }

    @Test
    fun `a withdrawn approval revokes the identity in the database, and a new service reads it as revoked`() {
        val identity = process().issue(agent7, request()).identity.workerIdentityId

        assertEquals(WorkerIdentityState.REVOKED, process(current = emptyMap()).read(agent7, identity)?.state)
        assertEquals(WorkerIdentityState.REVOKED, process().readBySandbox(WorkerReader(azp = "sandbox-reader"), "sandbox-1")?.state)
    }

    @Test
    fun `a repeat after a database round trip returns the same identity, though the end time has nanoseconds`() {
        val withNanos = request(expiresAt = START.plus(Duration.ofHours(2)).plusNanos(789))
        val first = process().issue(agent7, withNanos)

        val repeat = process().issue(agent7, withNanos)

        assertEquals(first.identity.workerIdentityId, repeat.identity.workerIdentityId)
        assertEquals(false, repeat.created)
    }

    @Test
    fun `an older process answers 503 for an identity that a newer process issued with a name only the newer approves, and stores nothing`() {
        val older = process(approved)
        val newer = process(withDeployKey)
        val secrets = setOf("github-token", "deploy-key")
        val identity = newer.issue(agent7, request(secrets = secrets)).identity.workerIdentityId

        val read = assertThrows(WorkerIdentityRefused::class.java) { older.read(agent7, identity) }
        val repeat = assertThrows(WorkerIdentityRefused::class.java) { older.issue(agent7, request(secrets = secrets)) }

        assertEquals(RefusalCode.APPROVALS_OUT_OF_DATE, read.code)
        assertEquals(RefusalCode.APPROVALS_OUT_OF_DATE, repeat.code)
        assertTrue(read.code.retryable)
        assertNull(store().findById(identity)!!.revokedAt)
        assertEquals(WorkerIdentityState.ACTIVE, newer.read(agent7, identity)!!.state)
    }

    @Test
    fun `a later process without the name stores the revoke, and a still later process that approves the name again reads it as revoked`() {
        val newer = process(withDeployKey)
        val identity = newer.issue(agent7, request(secrets = setOf("github-token", "deploy-key"))).identity.workerIdentityId

        val later = process(approved)
        assertEquals(WorkerIdentityState.REVOKED, later.read(agent7, identity)!!.state)
        assertNotNull(store().findById(identity)!!.revokedAt)

        val stillLater = process(withDeployKey)
        assertEquals(WorkerIdentityState.REVOKED, stillLater.read(agent7, identity)!!.state)
    }

    @Test
    fun `an older process issues, and a newer process without the name stores the revoke when it reads`() {
        val older = process(approved)
        val newer = process(mapOf("acme" to SuborgApprovals(egress = setOf("api-example"))))
        val identity = older.issue(agent7, request()).identity.workerIdentityId

        assertEquals(WorkerIdentityState.REVOKED, newer.read(agent7, identity)!!.state)
        assertNotNull(store().findById(identity)!!.revokedAt)
    }

    @Test
    fun `the generation of each process survives a round trip through the database and rises with each start`() {
        val first = store().nextGeneration()
        val second = store().nextGeneration()
        assertTrue(second > first, "the second start has the number $second, which is not above $first")

        val issuer = WorkerIdentityService(
            clock = FixedClock(START),
            approvals = { approved },
            issuingClients = setOf("agent-7"),
            newId = { "wid-${UUID.randomUUID()}" },
            log = {},
            generation = first,
            store = store(),
        )
        val identity = issuer.issue(agent7, request()).identity.workerIdentityId

        assertEquals(first, store().findById(identity)!!.issuedByGeneration)
    }
}
