package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.junit.jupiter.params.provider.ValueSource
import java.time.Clock

class CredentialProviderTest {
    @Test
    fun `answers the value to a worker that holds the grant and keeps it out of the log`() {
        val secret = freshSecret()
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), storeHolding(secret), lines)

        val result = provider.fetch(URI, actorOf("alpha"))

        val value = assertInstanceOf(FetchResult.Value::class.java, result)
        assertEquals(secret, String(value.bytes))
        assertFalse(lines.single().contains(secret))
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

    @ParameterizedTest
    @EnumSource(value = IdentityState::class, names = ["REVOKED", "EXPIRED", "UNKNOWN"])
    fun `refuses a worker identity in any state other than active, and reads no store`(state: IdentityState) {
        val store = storeHolding(freshSecret())
        val provider = providerOver(FakeGrants("alpha" to identity("alpha", state = state)), store, mutableListOf())

        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("alpha")))
        assertTrue(store.reads.isEmpty())
    }

    @Test
    fun `logs a revoked worker identity with its state revoked, and no other state word`() {
        val grants = FakeGrants("alpha" to identity("alpha"))
        grants.revoke("alpha")
        val lines = mutableListOf<String>()

        providerOver(grants, storeHolding(freshSecret()), lines).fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.contains("its state is revoked"), line)
        assertFalse(line.contains("expired"), line)
        assertFalse(line.contains("unknown"), line)
    }

    @Test
    fun `logs an identity that Grants reports as expired with its state expired, before its end time`() {
        val grants = FakeGrants("alpha" to identity("alpha", state = IdentityState.EXPIRED))
        val lines = mutableListOf<String>()

        providerOver(grants, storeHolding(freshSecret()), lines).fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.contains("its state is expired"), line)
        assertFalse(line.contains("revoked"), line)
    }

    @Test
    fun `logs an identity past its end time with its state expired and the end time`() {
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = NOW.minusSeconds(1)))
        val lines = mutableListOf<String>()

        providerOver(grants, storeHolding(freshSecret()), lines).fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.contains("its state is expired; its end time is ${NOW.minusSeconds(1)}"), line)
        assertFalse(line.contains("its state is revoked"), line)
        assertFalse(line.contains("its state is unknown"), line)
    }

    @Test
    fun `logs an identity in a state the provider does not know with its state unknown`() {
        val grants = FakeGrants("alpha" to identity("alpha", state = IdentityState.UNKNOWN))
        val lines = mutableListOf<String>()

        providerOver(grants, storeHolding(freshSecret()), lines).fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.contains("its state is unknown"), line)
        assertFalse(line.contains("its state is revoked"), line)
        assertFalse(line.contains("its state is expired"), line)
    }

    @Test
    fun `asks no port once the deadline has passed, and writes no value line`() {
        val store = storeHolding(freshSecret())
        val grants = FakeGrants("alpha" to identity("alpha"))
        val lines = mutableListOf<String>()
        val provider = providerOver(grants, store, lines)

        val result = provider.fetch(URI, actorOf("alpha"), deadline = Deadline.afterMillis(-1))

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertTrue(grants.asked.isEmpty(), grants.asked.toString())
        assertTrue(store.reads.isEmpty())
        assertFalse(lines.any { it.contains("result=value") })
    }

    @Test
    fun `asks no store once the deadline expires during the grants answer, and writes no value line`() {
        val store = storeHolding(freshSecret())
        val lines = mutableListOf<String>()
        val expiringGrants = object : WorkerGrants {
            override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity {
                deadline.expire()
                return identity(sandboxId)
            }
        }
        val provider = providerOver(expiringGrants, store, lines)

        val result = provider.fetch(URI, actorOf("alpha"), deadline = Deadline.afterMillis(60_000))

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertTrue(store.reads.isEmpty(), store.reads.toString())
        assertFalse(lines.any { it.contains("result=value") }, lines.toString())
    }

    @Test
    fun `writes no decision line once the caller has closed its ticket`() {
        val lines = mutableListOf<String>()
        val ticket = FetchTicket().also { it.close() }
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), storeHolding(freshSecret()), lines)

        provider.fetch(URI, actorOf("alpha"), ticket = ticket)

        assertTrue(lines.isEmpty(), lines.toString())
    }

    @Test
    fun `writes no value line when the deadline expires during the store read`() {
        val expiringStore = object : SecretStore {
            override fun read(suborg: String, grantName: String, deadline: Deadline): ByteArray {
                deadline.expire()
                return freshSecret().toByteArray()
            }
        }
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), expiringStore, lines)

        val result = provider.fetch(URI, actorOf("alpha"), deadline = Deadline.afterMillis(60_000))

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertFalse(lines.any { it.contains("result=value") }, lines.toString())
    }

    @Test
    fun `tells the caller that a decision line reached its ticket before the caller closed it`() {
        val lines = mutableListOf<String>()
        val ticket = FetchTicket()
        providerOver(FakeGrants("alpha" to identity("alpha")), storeHolding(freshSecret()), lines)
            .fetch(URI, actorOf("alpha"), ticket = ticket)

        assertTrue(ticket.close(), "a decision line reached the ticket, so the caller must answer with that decision")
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
            "bravo" to identity("bravo"),
            "delta" to identity("delta", secretNames = emptySet()),
        )
        grants.revoke("bravo")
        val provider = providerOver(grants, store, mutableListOf())

        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("alpha")))
        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("bravo")))
        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("charlie")))
        assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("delta")))

        assertTrue(store.reads.isEmpty())
    }

    @Test
    fun `keeps the value out of the log when the store fails`() {
        val secret = freshSecret()
        val store = FakeStore().apply { failure = PortFailure("the store said $secret") }
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, lines)

        val result = provider.fetch(URI, actorOf("alpha"))

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        val line = lines.single()
        assertFalse(line.contains(secret))
        assertTrue(line.contains("SecretStore"))
    }

    @Test
    fun `lets a runtime fault of the grants port through, with its port and class and no fault message`() {
        val secret = freshSecret()
        val fault = IllegalStateException("grants said $secret")
        val grants = FakeGrants("alpha" to identity("alpha")).apply { failure = fault }
        val lines = mutableListOf<String>()
        val provider = providerOver(grants, FakeStore(), lines)

        val thrown = assertThrows(ProviderFault::class.java) { provider.fetch(URI, actorOf("alpha")) }

        assertFaultOf(thrown, fault, "WorkerGrants", secret)
        val line = lines.single()
        assertEquals(
            "credential decision sandboxId=alpha workerIdentityId=none suborg=acme grant=payments result=fault port=WorkerGrants exception=IllegalStateException",
            line,
        )
        assertFalse(line.contains(secret))
    }

    @Test
    fun `lets a runtime fault of the store through, with its port and class and no fault message`() {
        val secret = freshSecret()
        val fault = IllegalStateException("the store said $secret")
        val store = FakeStore().apply { failure = fault }
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, lines)

        val thrown = assertThrows(ProviderFault::class.java) { provider.fetch(URI, actorOf("alpha")) }

        assertFaultOf(thrown, fault, "SecretStore", secret)
        val line = lines.single()
        assertEquals(
            "credential decision sandboxId=alpha workerIdentityId=worker-alpha suborg=acme grant=payments result=fault port=SecretStore exception=IllegalStateException",
            line,
        )
        assertFalse(line.contains(secret))
    }

    private fun assertFaultOf(thrown: ProviderFault, fault: Throwable, port: String, secret: String) {
        val message = thrown.message.orEmpty()
        assertTrue(message.contains(port) && message.contains("IllegalStateException"), message)
        assertTrue(message.contains("Identity"), message)
        assertFalse(message.contains(secret))
        assertNull(thrown.cause)
        assertArrayEquals(fault.stackTrace, thrown.stackTrace)
    }

    @Test
    fun `keeps a caller value with a quote or a line break on one escaped log line`() {
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants(), FakeStore(), lines)
        val actor = "spiffe://substrate-actor.local/actor/bad\"one\nline/sandbox-alpha"

        provider.fetch(URI, actor)

        val line = lines.single()
        assertFalse(line.contains("\n"))
        assertTrue(line.contains("bad\\\"one\\nline"))
    }

    @ParameterizedTest
    @ValueSource(ints = [0x00, 0x09, 0x1b, 0x7f, 0x85])
    fun `escapes each control character of a caller value, so the log line holds none`(code: Int) {
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants(), FakeStore(), lines)
        val actor = "spiffe://substrate-actor.local/actor/bad${Char(code)}one/sandbox-alpha"

        provider.fetch(URI, actor)

        val line = lines.single()
        assertTrue(line.none { it.isISOControl() }, line)
        assertTrue(line.contains("bad\\u" + "%04x".format(code) + "one"), line)
    }

    @Test
    fun `escapes a control character in the worker identity ID of a decision line`() {
        val lines = mutableListOf<String>()
        val identityWithTab = identity("alpha").copy(workerIdentityId = "worker-\talpha")
        val provider = providerOver(FakeGrants("alpha" to identityWithTab), storeHolding(freshSecret()), lines)

        provider.fetch(URI, actorOf("alpha"))

        val line = lines.single()
        assertTrue(line.none { it.isISOControl() }, line)
        assertTrue(line.contains("workerIdentityId=worker-\\u0009alpha"), line)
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
    fun `reports unavailable for a value that is empty or has a line break, and names the secret path in the fix`(value: String) {
        val store = FakeStore(mapOf(("acme" to "payments") to value.toByteArray()))
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        val unavailable = assertInstanceOf(FetchResult.Unavailable::class.java, provider.fetch(URI, actorOf("alpha")))

        assertTrue(unavailable.fix.contains("secret/data/kore-workers/acme/payments"), unavailable.fix)
        assertTrue(unavailable.fix.contains("Only a person writes"), unavailable.fix)
    }

    @Test
    fun `answers a stored value that starts with made-up-`() {
        val store = FakeStore(mapOf(("acme" to "payments") to "made-up-token".toByteArray()))
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        val value = assertInstanceOf(FetchResult.Value::class.java, provider.fetch(URI, actorOf("alpha")))

        assertEquals("made-up-token", String(value.bytes))
    }

    @ParameterizedTest
    @ValueSource(strings = ["value-without-prefix", "Made-up-with-capital", " made-up-after-space", "xmade-up-inside"])
    fun `refuses a stored value that does not start with made-up-, and logs no part of it`(value: String) {
        val store = FakeStore(mapOf(("acme" to "payments") to value.toByteArray()))
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, lines)

        val result = provider.fetch(URI, actorOf("alpha"))

        assertInstanceOf(FetchResult.Refused::class.java, result)
        val line = lines.single()
        assertTrue(line.contains("result=refused"), line)
        assertFalse(line.contains(value), line)
    }

    @Test
    fun `names the secret path and the made-up- prefix in the fix of a refusal of a stored value`() {
        val store = FakeStore(mapOf(("acme" to "payments") to "value-without-prefix".toByteArray()))
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())

        val refused = assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("alpha")))

        assertTrue(refused.reason.contains("payments"), refused.reason)
        assertTrue(refused.fix.contains("secret/data/kore-workers/acme/payments"), refused.fix)
        assertTrue(refused.fix.contains("made-up-"), refused.fix)
        assertTrue(refused.fix.contains("Only a person writes"), refused.fix)
    }

    @Test
    fun `reports unavailable when the grants port fails`() {
        val grants = FakeGrants().apply { failure = PortFailure("grants are down") }
        val provider = providerOver(grants, FakeStore(), mutableListOf())

        assertInstanceOf(FetchResult.Unavailable::class.java, provider.fetch(URI, actorOf("alpha")))
    }

    @Test
    fun `gives the fix of a port failure to the caller`() {
        val grants = FakeGrants().apply {
            failure = PortFailure("grants are down", "Set the token variable, then retry.", "Grants refused the token")
        }
        val provider = providerOver(grants, FakeStore(), mutableListOf())

        val result = provider.fetch(URI, actorOf("alpha"))

        val unavailable = assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertEquals("Set the token variable, then retry.", unavailable.fix)
        assertTrue(unavailable.reason.contains("Grants refused the token"))
    }

    @Test
    fun `refuses a URI over 1024 characters and reads no store`() {
        val store = storeHolding(freshSecret())
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), store, mutableListOf())
        val longUri = "ate-secret://kore/acme/" + "a".repeat(1024)

        val refused = assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(longUri, actorOf("alpha")))

        assertTrue(refused.reason.contains("more than 1024"), refused.reason)
        assertTrue(store.reads.isEmpty())
    }

    @Test
    fun `refuses a granted name whose store holds no value, and names the secret path in the fix`() {
        val provider = providerOver(FakeGrants("alpha" to identity("alpha")), FakeStore(), mutableListOf())

        val refused = assertInstanceOf(FetchResult.Refused::class.java, provider.fetch(URI, actorOf("alpha")))

        assertTrue(refused.fix.contains("secret/data/kore-workers/acme/payments"), refused.fix)
        assertTrue(refused.fix.contains("Only a person writes"), refused.fix)
    }

    @Test
    fun `refuses an actor whose sandbox ID is not a valid name and logs no sandbox ID from it`() {
        val lines = mutableListOf<String>()
        val provider = providerOver(FakeGrants(), FakeStore(), lines)

        val result = provider.fetch(URI, "spiffe://substrate-actor.local/actor/$ATESPACE/sandbox-Bad_Id")

        assertInstanceOf(FetchResult.Refused::class.java, result)
        val line = lines.single()
        assertTrue(line.contains(" sandboxId=none "))
    }

    @Test
    fun `refuses to start with an atespace that is not a valid name, and names the setting`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            CredentialProvider(FakeGrants(), FakeStore(), "Bad_Space", Clock.systemUTC()) {}
        }

        assertTrue(failure.message!!.contains(ProviderSettings.ATESPACE), failure.message)
    }
}
