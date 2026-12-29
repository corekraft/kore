package dev.kore.grants.persistence

import dev.kore.grants.worker.WorkerIdentity
import dev.kore.grants.worker.WorkerIdentityRequest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

private val START: Instant = Instant.parse("2026-12-22T10:00:00.123456Z")

private fun identity(sandboxId: String, id: String = "wid-$sandboxId"): WorkerIdentity =
    WorkerIdentity(
        workerIdentityId = id,
        request = WorkerIdentityRequest(
            sandboxId = sandboxId,
            suborg = "acme",
            product = "kore",
            lane = "lane-a",
            idea = "idea-1",
            requestedBy = "agent-7",
            role = null,
            egress = setOf("api-example", "cdn-example"),
            secrets = setOf("github-token"),
            expiresAt = START.plus(Duration.ofHours(2)),
        ),
        issuedAt = START,
        issuedByGeneration = 7L,
    )

class JdbiWorkerIdentityStoreTest {
    private val store = JdbiWorkerIdentityStore(TestDatabase.jdbi())

    @BeforeEach
    fun emptyTable() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE worker_identities") }
        }
    }

    @Test
    fun `the store finds an identity by its sandbox id with every field after a round trip`() {
        val identity = identity("sandbox-1")

        store.insertIfNoSandbox(identity)

        assertThat(store.findBySandbox("sandbox-1")).isEqualTo(identity)
    }

    @Test
    fun `the store refuses a second identity for a sandbox id and keeps the first`() {
        store.insertIfNoSandbox(identity("sandbox-1", id = "wid-first"))

        val inserted = store.insertIfNoSandbox(identity("sandbox-1", id = "wid-second"))

        assertThat(inserted).isFalse()
        assertThat(store.findBySandbox("sandbox-1")?.workerIdentityId).isEqualTo("wid-first")
    }

    @Test
    fun `the store keeps the time of the first revoke`() {
        store.insertIfNoSandbox(identity("sandbox-1"))

        store.revoke("wid-sandbox-1", START.plusSeconds(60))
        store.revoke("wid-sandbox-1", START.plusSeconds(120))

        assertThat(store.findById("wid-sandbox-1")?.revokedAt).isEqualTo(START.plusSeconds(60))
    }
}
