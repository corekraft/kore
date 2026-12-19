package dev.kore.grants.persistence

import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.service.Grant
import dev.kore.grants.service.GrantRequest
import dev.kore.grants.service.RequestState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Instant

class JdbcGrantStoreTest {
    private val store = JdbcGrantStore(TestDatabase.dataSource())

    @BeforeEach
    fun emptyTables() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE grant_requests, grants") }
        }
    }

    @Test
    fun `the store finds a saved request by id`() {
        val request = request(id = "req-1")

        store.saveRequest(request)

        assertThat(store.findRequest("req-1")).isEqualTo(request)
    }

    @Test
    fun `the store finds a saved request by its idempotency key`() {
        val request = request(id = "req-1")
        store.saveRequest(request)

        store.bindKey("key-1", "req-1")

        assertThat(store.findRequestByKey("key-1")).isEqualTo(request)
    }

    @Test
    fun `a conditional save with the current version changes the row and returns true`() {
        store.saveRequest(request(id = "req-1", version = 1))

        val changed = store.saveRequestIfVersion(request(id = "req-1", version = 2, state = RequestState.PENDING), expectedVersion = 1)

        assertThat(changed).isTrue()
        assertThat(store.findRequest("req-1")).isEqualTo(request(id = "req-1", version = 2, state = RequestState.PENDING))
    }

    @Test
    fun `a conditional save with another version changes nothing and returns false`() {
        val stored = request(id = "req-1", version = 2)
        store.saveRequest(stored)

        val changed = store.saveRequestIfVersion(request(id = "req-1", version = 3, state = RequestState.REFUSED), expectedVersion = 1)

        assertThat(changed).isFalse()
        assertThat(store.findRequest("req-1")).isEqualTo(stored)
    }

    @Test
    fun `the store finds a saved grant and then removes it`() {
        val grant = grant(id = "grant-1")
        store.saveGrant(grant)
        assertThat(store.findGrant("grant-1")).isEqualTo(grant)

        store.removeGrant("grant-1")

        assertThat(store.findGrant("grant-1")).isNull()
    }

    @Test
    fun `the list returns the requests in the order of creation`() {
        store.saveRequest(request(id = "req-late", createdAt = Instant.parse("2026-03-01T00:00:00Z")))
        store.saveRequest(request(id = "req-early", createdAt = Instant.parse("2026-01-01T00:00:00Z")))
        store.saveRequest(request(id = "req-middle", createdAt = Instant.parse("2026-02-01T00:00:00Z")))

        assertThat(store.listRequests().map { it.id })
            .containsExactly("req-early", "req-middle", "req-late")
    }

    private fun request(
        id: String,
        version: Int = 1,
        state: RequestState = RequestState.WAITING,
        createdAt: Instant = Instant.parse("2026-01-01T00:00:00Z"),
    ) = GrantRequest(
        id = id,
        caller = "caller-a",
        provider = "provider-b",
        component = "component-c",
        scopes = setOf("read", "write"),
        state = state,
        createdAt = createdAt,
        expiresAt = createdAt.plusSeconds(86400),
        version = version,
        sentChannels = setOf(Channel.INBOX, Channel.EMAIL),
    )

    private fun grant(id: String) = Grant(
        id = id,
        caller = "caller-a",
        provider = "provider-b",
        component = "component-c",
        scopes = setOf("read"),
        grantedAt = Instant.parse("2026-01-02T00:00:00Z"),
        decidedBy = "approver-d",
        reason = "needed for the report",
        revokedAt = Instant.parse("2026-01-03T00:00:00Z"),
        revokeReason = "no longer needed",
    )
}
