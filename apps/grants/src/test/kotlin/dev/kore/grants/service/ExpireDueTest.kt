package dev.kore.grants.service

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.provider.RecordingIdentityProvider
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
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

    @Test
    fun `expireDue skips a request that a decision changes between the re-read and the change`() {
        val store = ChangingAfterReadStore(InMemoryGrantStore())
        val creating = service(store, start)
        val request = creating.create("key-1", "client-a", "provider-a", "billing", setOf("read"))
        val expiring = service(store, fifteenDaysLater)
        store.changeAfterNextRead = {
            creating.decide(request.id, Decision.APPROVE, "", "reviewer-b", request.version)
        }

        val expired = expiring.expireDue()

        assertEquals(0, expired)
        assertEquals(RequestState.GRANTED, store.findRequest(request.id)?.state)
    }

    @Test
    fun `a notice that fails to send is sent again at the next run`() {
        val store = InMemoryGrantStore()
        val creating = service(store, start)
        val request = creating.create("key-1", "client-a", "provider-a", "billing", setOf("read"))
        val oneDayLater = start.plus(Duration.ofHours(25))
        val failing = FailingOnceNoticeSink()

        assertThrows(IllegalStateException::class.java) {
            service(store, oneDayLater, failing).expireDue()
        }
        assertFalse(store.findRequest(request.id)?.sentChannels?.contains(Channel.EMAIL) ?: true)

        val retrying = RecordingNoticeSink()
        service(store, oneDayLater, retrying).expireDue()

        assertTrue(store.findRequest(request.id)?.sentChannels?.contains(Channel.EMAIL) ?: false)
        assertEquals(listOf(Channel.EMAIL), retrying.calls.map { it.channel })
    }

    private fun service(store: GrantStore, at: Instant, sink: NoticeSink = notices): GrantService =
        GrantService(store, policies, provider, sink, Clock.fixed(at, ZoneOffset.UTC))

    private class ChangingAfterSnapshotStore(private val inner: GrantStore) : GrantStore by inner {
        var changeAfterNextSnapshot: (() -> Unit)? = null

        override fun listRequests(): List<GrantRequest> {
            val snapshot = inner.listRequests()
            val change = changeAfterNextSnapshot
            changeAfterNextSnapshot = null
            change?.invoke()
            return snapshot
        }
    }

    private class ChangingAfterReadStore(private val inner: GrantStore) : GrantStore by inner {
        var changeAfterNextRead: (() -> Unit)? = null

        override fun findRequest(id: String): GrantRequest? {
            val read = inner.findRequest(id)
            val change = changeAfterNextRead
            changeAfterNextRead = null
            change?.invoke()
            return read
        }
    }

    private class FailingOnceNoticeSink : NoticeSink {
        private var failed = false

        override fun send(channel: Channel, request: GrantRequest) {
            if (channel == Channel.EMAIL && !failed) {
                failed = true
                throw IllegalStateException("The mail server refused the notice.")
            }
        }
    }
}
