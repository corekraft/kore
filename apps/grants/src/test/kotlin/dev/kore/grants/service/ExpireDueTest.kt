package dev.kore.grants.service

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.provider.RecordingIdentityProvider
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

class ExpireDueTest {
    private val start: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val fifteenDaysLater: Instant = start.plus(Duration.ofDays(15))
    private val policies = InMemoryPolicyStore()
    private val provider = RecordingIdentityProvider()
    private val notices = RecordingNoticeSink()

    @Test
    fun `expireDue skips a request that a decision changed after the snapshot`() {
        val store = ChangingAfterSnapshotStore(InMemoryGrantStore())
        val creating = service(store, start)
        val request = creating.create("key-1", "client-a", "provider-a", "billing", setOf("read"))
        val expiring = service(store, fifteenDaysLater)
        val noticesBefore = notices.calls.size
        store.changeAfterNextSnapshot = {
            creating.decide(request.id, Decision.APPROVE, "", "reviewer-b", request.version)
        }

        val expired = expiring.expireDue()

        assertEquals(0, expired)
        assertEquals(RequestState.GRANTED, store.findRequest(request.id)?.state)
        assertEquals(noticesBefore, notices.calls.size)
    }

    private fun service(store: GrantStore, at: Instant): GrantService =
        GrantService(store, policies, provider, notices, Clock.fixed(at, ZoneOffset.UTC))

    private class ChangingAfterSnapshotStore(private val inner: GrantStore) : GrantStore by inner {
        var changeAfterNextSnapshot: (() -> Unit)? = null

        override fun listRequests(): List<GrantRequest> {
            val snapshot = inner.listRequests()
            changeAfterNextSnapshot?.invoke()
            changeAfterNextSnapshot = null
            return snapshot
        }
    }
}
