package dev.kore.grants.service

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.lifecycle.EXPIRY
import dev.kore.grants.provider.IdentityProviderPort
import dev.kore.grants.provider.ProviderCall
import dev.kore.grants.provider.RecordingIdentityProvider
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class GrantServiceDecisionTest {
    private val now = Instant.parse("2026-12-19T10:00:00Z")
    private val policies = InMemoryPolicyStore()
    private val provider = RecordingIdentityProvider()
    private val flaky = FlakyIdentityProvider(provider)
    private val notices = RecordingNoticeSink()
    private val store = InMemoryGrantStore()
    private val service = serviceAt(now)

    @Test
    fun `approve saves a grant and calls grantScopes`() {
        val request = waitingRequest()
        val granted = service.decide(request.id, Decision.APPROVE, "needed for billing", DECIDER, request.version)
        assertEquals(RequestState.GRANTED, granted.state)
        assertEquals(
            listOf(ProviderCall("grant", CALLER, PROVIDER, COMPONENT, setOf("read"))),
            provider.calls,
        )
        val grant = store.findGrant(request.id)
        assertEquals(DECIDER, grant?.decidedBy)
        assertEquals("needed for billing", grant?.reason)
    }

    @Test
    fun `refuse sets refused and calls nothing`() {
        val request = waitingRequest()
        val refused = service.decide(request.id, Decision.REFUSE, "not needed", DECIDER, request.version)
        assertEquals(RequestState.REFUSED, refused.state)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
        assertNull(store.findGrant(request.id))
    }

    @Test
    fun `the code refuses a decision by the caller`() {
        val request = waitingRequest()
        val error =
            assertThrows(IllegalArgumentException::class.java) {
                service.decide(request.id, Decision.APPROVE, "self", CALLER, request.version)
            }
        assertEquals("Only the provider decides this request. Ask the provider to decide it.", error.message)
        assertEquals(RequestState.WAITING, store.findRequest(request.id)?.state)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `a decision on a request that is not waiting fails`() {
        val request = waitingRequest()
        val granted = service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        val error =
            assertThrows(IllegalStateException::class.java) {
                service.decide(request.id, Decision.REFUSE, "changed mind", DECIDER, granted.version)
            }
        assertEquals(
            "The grant request is `GRANTED`, so a `REFUSE` decision cannot change it. Read the grant request to see its state; only a waiting request takes a decision.",
            error.message,
        )
        assertEquals(RequestState.GRANTED, store.findRequest(request.id)?.state)
        assertEquals(1, provider.calls.size)
    }

    @Test
    fun `a repeat decision with the same outcome returns the stored request`() {
        val request = waitingRequest()
        val granted = service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        val again = service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        assertEquals(granted, again)
        assertEquals(1, provider.calls.size)
    }

    @Test
    fun `a decision with a stale version fails and changes nothing`() {
        val request = waitingRequest()
        val error =
            assertThrows(StaleVersionException::class.java) {
                service.decide(request.id, Decision.APPROVE, "needed", DECIDER, expectedVersion = request.version + 1)
            }
        assertEquals(
            "The grant request changed after you read it. Read it again, then retry decide with the version the read returns: a retry with a fresh read can help.",
            error.message,
        )
        assertEquals(RequestState.WAITING, store.findRequest(request.id)?.state)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `approve of a pending request finishes the grant`() {
        val request = waitingRequest()
        flaky.failNextGrant = true
        assertThrows(ProviderDown::class.java) {
            service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        }
        val pending = store.findRequest(request.id)
        assertEquals(RequestState.PENDING, pending?.state)
        val granted = service.decide(request.id, Decision.APPROVE, "needed", DECIDER, pending!!.version)
        assertEquals(RequestState.GRANTED, granted.state)
        assertEquals(
            listOf(ProviderCall("grant", CALLER, PROVIDER, COMPONENT, setOf("read"))),
            provider.calls,
        )
    }

    @Test
    fun `refuse of a pending request fails and changes nothing`() {
        val request = waitingRequest()
        flaky.failNextGrant = true
        assertThrows(ProviderDown::class.java) {
            service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        }
        val pending = store.findRequest(request.id)
        val error =
            assertThrows(IllegalStateException::class.java) {
                service.decide(request.id, Decision.REFUSE, "changed mind", DECIDER, pending!!.version)
            }
        assertEquals(
            "The grant request is still being granted, so it cannot be refused. Send decide with APPROVE to finish it.",
            error.message,
        )
        assertEquals(RequestState.PENDING, store.findRequest(request.id)?.state)
    }

    @Test
    fun `revoke sets revokedAt and calls revokeScopes`() {
        val request = waitingRequest()
        service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        val revoked = service.revoke(request.id, "left the project")
        assertEquals(now, revoked.revokedAt)
        assertEquals("left the project", revoked.revokeReason)
        assertEquals(
            listOf(
                ProviderCall("grant", CALLER, PROVIDER, COMPONENT, setOf("read")),
                ProviderCall("revoke", CALLER, PROVIDER, COMPONENT),
            ),
            provider.calls,
        )
    }

    @Test
    fun `a second revoke calls nothing`() {
        val request = waitingRequest()
        service.decide(request.id, Decision.APPROVE, "needed", DECIDER, request.version)
        val first = service.revoke(request.id, "left the project")
        val second = service.revoke(request.id, "again")
        assertEquals(first, second)
        assertEquals(
            listOf(
                ProviderCall("grant", CALLER, PROVIDER, COMPONENT, setOf("read")),
                ProviderCall("revoke", CALLER, PROVIDER, COMPONENT),
            ),
            provider.calls,
        )
    }

    @Test
    fun `revoke of an id with no grant fails`() {
        val request = waitingRequest()
        val error = assertThrows(NoSuchElementException::class.java) { service.revoke(request.id, "left the project") }
        assertEquals(
            "The grant request `${request.id}` has no grant to revoke. Only an approved request has a grant. Read the grant request to see its state.",
            error.message,
        )
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `expireDue changes only the requests that are 14 days old`() {
        val old = serviceAt(now.minus(EXPIRY)).let { createWaiting(it) }
        val fresh = createWaiting(service)
        service.expireDue()
        assertEquals(RequestState.EXPIRED, store.findRequest(old.id)?.state)
        assertEquals(RequestState.WAITING, store.findRequest(fresh.id)?.state)
    }

    @Test
    fun `expireDue sends the email notice once after the delay`() {
        val request = createWaiting(service)
        serviceAt(now.plus(Duration.ofHours(23))).expireDue()
        assertEquals(0, emailNotices(request))
        serviceAt(now.plus(Duration.ofHours(25))).expireDue()
        serviceAt(now.plus(Duration.ofHours(26))).expireDue()
        assertEquals(1, emailNotices(request))
    }

    @Test
    fun `expireDue returns the count`() {
        createWaiting(serviceAt(now.minus(EXPIRY)))
        createWaiting(serviceAt(now.minus(EXPIRY)))
        createWaiting(service)
        assertEquals(2, service.expireDue())
    }

    private fun serviceAt(at: Instant): GrantService =
        GrantService(
            store = store,
            policies = policies,
            provider = flaky,
            notices = notices,
            clock = Clock.fixed(at, ZoneOffset.UTC),
        )

    private fun createWaiting(service: GrantService): GrantRequest =
        service.create(
            idempotencyKey = UUID.randomUUID().toString(),
            caller = CALLER,
            provider = PROVIDER,
            component = COMPONENT,
            scopes = setOf("read"),
        )

    private fun waitingRequest(): GrantRequest = createWaiting(service)

    private fun emailNotices(request: GrantRequest): Int =
        notices.calls.count { it.channel == Channel.EMAIL && it.request.id == request.id }

    private class ProviderDown : RuntimeException("The identity provider did not apply the grant.")

    private class FlakyIdentityProvider(private val recorded: IdentityProviderPort) : IdentityProviderPort {
        var failNextGrant = false

        override fun grantScopes(caller: String, provider: String, component: String, scopes: Set<String>) {
            if (failNextGrant) {
                failNextGrant = false
                throw ProviderDown()
            }
            recorded.grantScopes(caller, provider, component, scopes)
        }

        override fun revokeScopes(caller: String, provider: String, component: String) {
            recorded.revokeScopes(caller, provider, component)
        }
    }

    private companion object {
        const val CALLER = "client-a"
        const val PROVIDER = "provider-a"
        const val COMPONENT = "billing"
        const val DECIDER = "provider-a"
    }
}

