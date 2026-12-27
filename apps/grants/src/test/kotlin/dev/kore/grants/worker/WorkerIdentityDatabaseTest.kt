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

    @BeforeEach
    fun emptyTable() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE worker_identities") }
        }
    }

    private fun service(now: Instant = START): WorkerIdentityService =
        WorkerIdentityService(
            clock = FixedClock(now),
            approvals = approved,
            newId = { "wid-${UUID.randomUUID()}" },
            log = {},
            store = JdbiWorkerIdentityStore(TestDatabase.jdbi()),
        )

    private fun request(
        sandboxId: String = "sandbox-1",
        expiresAt: Instant = START.plus(Duration.ofHours(2)),
    ) = WorkerIdentityRequest(
        sandboxId = sandboxId,
        suborg = "acme",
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
        val identity = first.issue(request()).identity
        first.revoke(identity.workerIdentityId)

        val refused = assertThrows(WorkerIdentityRefused::class.java) { service().issue(request()) }

        assertEquals(RefusalCode.SANDBOX_ENDED, refused.code)
        assertEquals(WorkerIdentityState.REVOKED, service().readBySandbox("sandbox-1")?.state)
    }

    @Test
    fun `refuses a sandbox id that another suborg holds and keeps the first identity`() {
        val beta = approved.getValue("acme")
        val service = WorkerIdentityService(
            clock = FixedClock(START),
            approvals = approved + ("beta" to beta),
            newId = { "wid-${UUID.randomUUID()}" },
            log = {},
            store = JdbiWorkerIdentityStore(TestDatabase.jdbi()),
        )
        val first = service.issue(request()).identity

        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service.issue(request().copy(suborg = "beta"))
        }

        assertEquals(RefusalCode.SANDBOX_CONFLICT, refusal.code)
        assertEquals(first, service.readBySandbox("sandbox-1")!!.identity)
    }

    @Test
    fun `a repeat after a database round trip returns the same identity, though the end time has nanoseconds`() {
        val withNanos = request(expiresAt = START.plus(Duration.ofHours(2)).plusNanos(789))
        val first = service().issue(withNanos)

        val repeat = service().issue(withNanos)

        assertEquals(first.identity.workerIdentityId, repeat.identity.workerIdentityId)
        assertEquals(false, repeat.created)
    }
}
