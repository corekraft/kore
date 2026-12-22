package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

private const val ATESPACE = "atespace-one"
private const val URI = "ate-secret://kore/acme/payments"
private val NOW: Instant = Instant.parse("2026-12-22T10:00:00Z")

private fun actorOf(sandboxId: String) = "spiffe://substrate-actor.local/actor/$ATESPACE/sandbox-$sandboxId"

private fun identity(
    sandboxId: String,
    suborg: String = "acme",
    secretNames: Set<String> = setOf("payments"),
    endsAt: Instant = NOW.plusSeconds(3600),
) = WorkerIdentity(
    workerIdentityId = "worker-$sandboxId",
    suborg = suborg,
    secretNames = secretNames,
    endsAt = endsAt,
    revoked = false,
)

private fun freshSecret(): String = "value-${UUID.randomUUID()}"

private class FakeGrants(vararg identities: Pair<String, WorkerIdentity>) : WorkerGrants {
    val identities = mutableMapOf(*identities)
    var failure: RuntimeException? = null

    override fun findBySandbox(sandboxId: String): WorkerIdentity? {
        failure?.let { throw it }
        return identities[sandboxId]
    }

    fun revoke(sandboxId: String) {
        identities[sandboxId] = identities.getValue(sandboxId).copy(revoked = true)
    }
}

private class FakeStore(private val values: Map<Pair<String, String>, ByteArray> = emptyMap()) : SecretStore {
    val reads = mutableListOf<Pair<String, String>>()
    var failure: RuntimeException? = null

    override fun read(suborg: String, grantName: String): ByteArray? {
        reads += suborg to grantName
        failure?.let { throw it }
        return values[suborg to grantName]
    }
}

private fun storeHolding(secret: String) = FakeStore(mapOf(("acme" to "payments") to secret.toByteArray()))

private fun providerOver(
    grants: WorkerGrants,
    store: SecretStore,
    lines: MutableList<String>,
    now: Instant = NOW,
) = CredentialProvider(grants, store, ATESPACE, Clock.fixed(now, ZoneOffset.UTC)) { lines.add(it) }

class CredentialProviderTest {
    @Test
    fun `answers the value to a worker that holds the grant`() {
        val secret = freshSecret()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), storeHolding(secret), mutableListOf())

        val result = provider.fetch(URI, actorOf("alpha"))

        val value = assertInstanceOf(FetchResult.Value::class.java, result)
        assertEquals(secret, String(value.bytes))
    }

    @Test
    fun `refuses a second actor that holds no grant`() {
        val provider = providerOver(
            FakeGrants("alpha" to identity("alpha"), "bravo" to identity("bravo", secretNames = emptySet())),
            storeHolding(freshSecret()),
            mutableListOf(),
        )
        provider.fetch(URI, actorOf("alpha"))

        val result = provider.fetch(URI, actorOf("bravo"))

        assertInstanceOf(FetchResult.Refused::class.java, result)
    }

    @Test
    fun `refuses the first actor after a revoke`() {
        val grants = FakeGrants("alpha" to identity("alpha"))
        val provider = providerOver(grants, storeHolding(freshSecret()), mutableListOf())
        assertInstanceOf(FetchResult.Value::class.java, provider.fetch(URI, actorOf("alpha")))

        grants.revoke("alpha")
        val result = provider.fetch(URI, actorOf("alpha"))

        assertInstanceOf(FetchResult.Refused::class.java, result)
    }

    @Test
    fun `refuses a URI that names another suborg`() {
        val store = storeHolding(freshSecret())
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        val result = provider.fetch("ate-secret://kore/other/payments", actorOf("alpha"))

        assertInstanceOf(FetchResult.Refused::class.java, result)
        assertTrue(store.reads.isEmpty())
    }

    @Test
    fun `does not read the store for a refused fetch`() {
        val store = storeHolding(freshSecret())
        val grants = FakeGrants(
            "alpha" to identity("alpha", endsAt = NOW.minusSeconds(1)),
        )
        val provider = providerOver(grants, store, mutableListOf())

        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("alpha")))
        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("charlie")))

        assertTrue(store.reads.isEmpty())
    }

    @Test
    fun `keeps the value out of the log when the store fails`() {
        val secret = freshSecret()
        val store = FakeStore().apply { failure = IllegalStateException("the store said $secret") }
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, lines)

        val result = provider.fetch(URI, actorOf("alpha"))

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        val line = lines.single()
        assertFalse(line.contains(secret))
        assertTrue(line.contains("IllegalStateException"))
    }

    @Test
    fun `writes a log line that names the reason and the fix of a refusal`() {
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants(), FakeStore(), lines)

        provider.fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.contains("result=refused"))
        assertTrue(line.contains("reason="))
        assertTrue(line.contains("fix="))
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "https://kore/acme/payments",
            "ate-secret://other/acme/payments",
            "ate-secret://kore:8443/acme/payments",
            "ate-secret://user@kore/acme/payments",
            "ate-secret://kore/acme/payments?x=1",
            "ate-secret://kore/acme/payments#x",
            "ate-secret://kore/acme/pay%6Dents",
            "ate-secret://kore/acme/payments/extra",
        ],
    )
    fun `refuses a URI with another scheme, host, port, user data, query, fragment, encoding or path`(uri: String) {
        val store = storeHolding(freshSecret())
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(uri, actorOf("alpha")))
        assertTrue(store.reads.isEmpty())
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "spiffe://other.local/actor/atespace-one/sandbox-alpha",
            "spiffe://substrate-actor.local/actor/atespace-two/sandbox-alpha",
            "spiffe://substrate-actor.local/actor/atespace-one/alpha",
            "spiffe://substrate-actor.local/actor/atespace-one/sandbox-alpha/extra",
        ],
    )
    fun `refuses an actor that is not the sandbox form of this atespace`(actor: String) {
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), storeHolding(freshSecret()), mutableListOf())

        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actor))
    }

    @ParameterizedTest
    @ValueSource(strings = ["", "first\nsecond", "first\rsecond"])
    fun `reports unavailable for a value that is empty or has a line break`(value: String) {
        val store = FakeStore(mapOf(("acme" to "payments") to value.toByteArray()))
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        assertInstanceOf(FetchResult.Unavailable::class.java, provider.fetch(URI, actorOf("alpha")))
    }

    @Test
    fun `reports unavailable when the grants port fails`() {
        val grants = FakeGrants().apply { failure = IllegalStateException("grants are down") }
        val provider = providerOver(grants, FakeStore(), mutableListOf())

        assertInstanceOf(FetchResult.Unavailable::class.java, provider.fetch(URI, actorOf("alpha")))
    }
}
