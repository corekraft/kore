package dev.kore.grants.service

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.decisions.Policy
import dev.kore.grants.lifecycle.Channel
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

class GrantServiceTest {
    private val now = Instant.parse("2026-12-19T10:00:00Z")
    private val policies = InMemoryPolicyStore()
    private val provider = RecordingIdentityProvider()
    private val flaky = FlakyIdentityProvider(provider)
    private val notices = RecordingNoticeSink()
    private val store = InMemoryGrantStore()
    private val service =
        GrantService(
            store = store,
            policies = policies,
            provider = flaky,
            notices = notices,
            clock = Clock.fixed(now, ZoneOffset.UTC),
        )

    @Test
    fun `no policy gives waiting and sends the inbox and the agent notices`() {
        val request = create()
        assertEquals(RequestState.WAITING, request.state)
        assertEquals(
            listOf(
                NoticeCall(Channel.INBOX, request),
                NoticeCall(Channel.AGENT, request),
            ),
            notices.calls,
        )
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `approve gives granted and calls grantScopes`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val request = create()
        assertEquals(RequestState.GRANTED, request.state)
        assertEquals(
            listOf(ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read"))),
            provider.calls,
        )
        assertEquals(emptyList<NoticeCall>(), notices.calls)
    }

    @Test
    fun `refuse gives refused and calls nothing`() {
        policies.put("provider-a", "*", Policy.REFUSE)
        val request = create()
        assertEquals(RequestState.REFUSED, request.state)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
        assertEquals(emptyList<NoticeCall>(), notices.calls)
        assertNull(store.findGrant(request.id))
    }

    @Test
    fun `a request holds the expiry of 14 days`() {
        val request = create()
        assertEquals(now.plus(Duration.ofDays(14)), request.expiresAt)
    }

    @Test
    fun `read returns the request`() {
        val request = create()
        assertEquals(request, service.read(request.id))
    }

    @Test
    fun `read of an unknown id fails`() {
        val error = assertThrows(NoSuchElementException::class.java) { service.read("no-such-id") }
        assertEquals(
            "No grant request has the id `no-such-id`. List the grant requests of a provider to find an id.",
            error.message,
        )
    }

    @Test
    fun `list filters by provider`() {
        val mine = create(provider = "provider-a")
        create(provider = "provider-b")
        assertEquals(listOf(mine), service.list("provider-a"))
    }

    @Test
    fun `remove of a granted request calls revokeScopes`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val request = create()
        val removed = service.remove(request.id, request.version)
        assertEquals(RequestState.REMOVED, removed.state)
        assertEquals(
            listOf(
                ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read")),
                ProviderCall("revoke", "client-a", "provider-a", "billing"),
            ),
            provider.calls,
        )
        assertNull(store.findGrant(request.id))
    }

    @Test
    fun `remove of a waiting request calls nothing`() {
        val request = create()
        service.remove(request.id, request.version)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `remove of an expired request gives it unchanged and calls nothing`() {
        val request = create()
        val expired = request.copy(state = RequestState.EXPIRED, version = request.version + 1)
        store.saveRequest(expired)
        assertEquals(expired, service.remove(request.id, expired.version))
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    @Test
    fun `send twice gives the stored request and calls grantScopes once`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val key = UUID.randomUUID().toString()
        val first = create(key = key)
        val second = create(key = key)
        assertEquals(first, second)
        assertEquals(
            listOf(ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read"))),
            provider.calls,
        )
    }

    @Test
    fun `same key other body fails and calls nothing`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val key = UUID.randomUUID().toString()
        create(key = key, scopes = setOf("read"))
        val error =
            assertThrows(IdempotencyKeyReusedException::class.java) {
                create(key = key, scopes = setOf("write"))
            }
        assertEquals(
            "The Idempotency-Key was used for another grant request. Send a new key for a new request.",
            error.message,
        )
        assertEquals(1, provider.calls.size)
    }

    @Test
    fun `remove of a request still being granted fails and leaves it pending`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val key = UUID.randomUUID().toString()
        flaky.failNextGrant = true
        assertThrows(ProviderDown::class.java) { create(key = key) }
        val pending = store.findRequestByKey(key)!!
        assertThrows(RequestStillPendingException::class.java) {
            service.remove(pending.id, pending.version)
        }
        assertEquals(RequestState.PENDING, store.findRequest(pending.id)?.state)
    }

    @Test
    fun `stop and run again resumes the pending request`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val key = UUID.randomUUID().toString()
        flaky.failNextGrant = true
        assertThrows(ProviderDown::class.java) { create(key = key) }
        assertEquals(RequestState.PENDING, store.findRequestByKey(key)?.state)
        assertEquals(RequestState.GRANTED, create(key = key).state)
        assertEquals(
            listOf(ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read"))),
            provider.calls,
        )
    }

    @Test
    fun `remove twice revokes once and gives the removed request`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val request = create()
        val first = service.remove(request.id, request.version)
        val second = service.remove(request.id, first.version)
        assertEquals(first, second)
        assertEquals(RequestState.REMOVED, second.state)
        assertEquals(
            listOf(
                ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read")),
                ProviderCall("revoke", "client-a", "provider-a", "billing"),
            ),
            provider.calls,
        )
    }

    @Test
    fun `a repeat remove with the earlier version gives the removed request and changes nothing`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val request = create()
        val first = service.remove(request.id, request.version)
        val again = service.remove(request.id, request.version)
        assertEquals(first, again)
        assertEquals(RequestState.REMOVED, again.state)
        assertEquals(first.version, store.findRequest(request.id)?.version)
        assertEquals(
            listOf(
                ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read")),
                ProviderCall("revoke", "client-a", "provider-a", "billing"),
            ),
            provider.calls,
        )
    }

    @Test
    fun `remove with a stale version is refused and changes nothing`() {
        policies.put("provider-a", "*", Policy.APPROVE)
        val request = create()
        val error =
            assertThrows(StaleVersionException::class.java) {
                service.remove(request.id, expectedVersion = request.version - 1)
            }
        assertEquals(
            "The grant request changed after you read it. Read it again, then retry remove with the version the read returns: a retry with a fresh read can help.",
            error.message,
        )
        assertEquals(RequestState.GRANTED, store.findRequest(request.id)?.state)
        assertEquals(
            listOf(ProviderCall("grant", "client-a", "provider-a", "billing", setOf("read"))),
            provider.calls,
        )
    }

    private fun create(
        key: String = UUID.randomUUID().toString(),
        caller: String = "client-a",
        provider: String = "provider-a",
        component: String = "billing",
        scopes: Set<String> = setOf("read"),
    ): GrantRequest =
        service.create(
            idempotencyKey = key,
            caller = caller,
            provider = provider,
            component = component,
            scopes = scopes,
        )
}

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
