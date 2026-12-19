package dev.kore.grants.service

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.decisions.Policy
import dev.kore.grants.lifecycle.Channel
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

class GrantServiceTest {
    private val now = Instant.parse("2026-12-19T10:00:00Z")
    private val policies = InMemoryPolicyStore()
    private val provider = RecordingIdentityProvider()
    private val notices = RecordingNoticeSink()
    private val store = InMemoryGrantStore()
    private val service =
        GrantService(
            store = store,
            policies = policies,
            provider = provider,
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
        val removed = service.remove(request.id)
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
        service.remove(request.id)
        assertEquals(emptyList<ProviderCall>(), provider.calls)
    }

    private fun create(
        caller: String = "client-a",
        provider: String = "provider-a",
        component: String = "billing",
        scopes: Set<String> = setOf("read"),
    ): GrantRequest = service.create(caller = caller, provider = provider, component = component, scopes = scopes)
}
