package dev.kore.grants.worker

import dev.kore.grants.persistence.JdbiWorkerIdentityStore
import dev.kore.grants.persistence.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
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
    private val agent7 = WorkerCaller(azp = "agent-7", suborg = "acme")

    @BeforeEach
    fun emptyTable() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE worker_identities") }
        }
    }

    private fun service(now: Instant = START, current: Map<String, SuborgApprovals> = approved): WorkerIdentityService =
        WorkerIdentityService(
            clock = FixedClock(now),
            approvals = { current },
            issuingClients = setOf("agent-7"),
            newId = { "wid-${UUID.randomUUID()}" },
            log = {},
            store = JdbiWorkerIdentityStore(TestDatabase.jdbi()),
        )

    private fun request(
        sandboxId: String = "sandbox-1",
        expiresAt: Instant = START.plus(Duration.ofHours(2)),
        suborg: String = "acme",
    ) = WorkerIdentityRequest(
        sandboxId = sandboxId,
        suborg = suborg,
        product = "kore",
        lane = "lane-a",
        idea = "idea-1",
        requestedBy = "agent-7",
        egress = setOf("api-example"),
        secrets = setOf("github-token"),
        expiresAt = expiresAt,
    )

    @Test
    fun `a new service on the same database refuses a sandbox id that the first service revoked`() {
        val first = service()
        val identity = first.issue(agent7, request()).identity
        first.revoke(agent7, identity.workerIdentityId)

        val refused = assertThrows(WorkerIdentityRefused::class.java) { service().issue(agent7, request()) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refused.code)
        assertEquals(WorkerIdentityState.REVOKED, service().readBySandbox("sandbox-1")?.state)
    }

    @Test
    fun `refuses a sandbox id that another suborg holds and keeps the first identity`() {
        val service = service(current = approved + ("beta" to approved.getValue("acme")))
        val first = service.issue(agent7, request()).identity

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(WorkerCaller(azp = "agent-7", suborg = "beta"), request(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
        assertEquals(first, service.readBySandbox("sandbox-1")!!.identity)
    }

    @Test
    fun `a withdrawn approval revokes the identity in the database, and a new service reads it as revoked`() {
        val identity = service().issue(agent7, request()).identity.workerIdentityId

        assertEquals(WorkerIdentityState.REVOKED, service(current = emptyMap()).read(agent7, identity)?.state)
        assertEquals(WorkerIdentityState.REVOKED, service().readBySandbox("sandbox-1")?.state)
    }

    @Test
    fun `a repeat after a database round trip returns the same identity, though the end time has nanoseconds`() {
        val withNanos = request(expiresAt = START.plus(Duration.ofHours(2)).plusNanos(789))
        val first = service().issue(agent7, withNanos)

        val repeat = service().issue(agent7, withNanos)

        assertEquals(first.identity.workerIdentityId, repeat.identity.workerIdentityId)
        assertEquals(false, repeat.created)
    }
}
