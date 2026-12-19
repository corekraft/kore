package dev.kore.grants.lifecycle

import dev.kore.grants.lifecycle.Channel.AGENT
import dev.kore.grants.lifecycle.Channel.EMAIL
import dev.kore.grants.lifecycle.Channel.INBOX
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

class RequestLifecycleTest {
    private val createdAt: Instant = Instant.parse("2026-01-01T00:00:00Z")

    @Test
    fun `expiresAt adds 14 days`() {
        assertEquals(Instant.parse("2026-01-15T00:00:00Z"), expiresAt(createdAt))
    }

    @Test
    fun `a request is not expired one second before the limit`() {
        val oneSecondBefore = expiresAt(createdAt).minusSeconds(1)

        assertFalse(isExpired(createdAt, oneSecondBefore))
    }

    @Test
    fun `isExpired is true at the limit`() {
        assertTrue(isExpired(createdAt, expiresAt(createdAt)))
    }

    @Test
    fun `the inbox and the agent are due at once`() {
        assertEquals(setOf(INBOX, AGENT), noticesDue(createdAt, createdAt, emptySet()))
    }

    @Test
    fun `the email is not due before the delay`() {
        val oneSecondBeforeDelay = createdAt.plus(Duration.ofHours(24)).minusSeconds(1)

        assertEquals(setOf(INBOX, AGENT), noticesDue(createdAt, oneSecondBeforeDelay, emptySet()))
    }

    @Test
    fun `the email is due at the delay`() {
        val atDelay = createdAt.plus(Duration.ofHours(24))

        assertEquals(setOf(INBOX, AGENT, EMAIL), noticesDue(createdAt, atDelay, emptySet()))
    }

    @Test
    fun `a sent channel is not due again`() {
        val atDelay = createdAt.plus(Duration.ofHours(24))

        assertEquals(setOf(AGENT), noticesDue(createdAt, atDelay, setOf(INBOX, EMAIL)))
    }

    @Test
    fun `no channel is due after the expiry`() {
        val afterExpiry = expiresAt(createdAt).plusSeconds(1)

        assertEquals(emptySet<Channel>(), noticesDue(createdAt, afterExpiry, emptySet()))
    }
}
