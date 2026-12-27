package dev.kore.agentruntime.credentials

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito

class WorkerCredentialsTest {
    private val now = Instant.parse("2026-12-22T12:00:00Z")
    private val value = listOf("fake", "value", UUID.randomUUID().toString()).joinToString("-")
    private val bindings = Mockito.mock(WorkerBindings::class.java)
    private val grants = Mockito.mock(GrantState::class.java)
    private val uses = mutableListOf<CredentialUse>()
    private val secrets = Mockito.mock(SecretsPort::class.java)
    private val credentials =
        WorkerCredentials(bindings, grants, secrets, { uses.add(it) }, Clock.fixed(now, ZoneOffset.UTC))

    private fun bind(expiresAt: Instant = now.plusSeconds(60)) {
        Mockito.`when`(bindings.find("worker-1")).thenReturn(
            BindRequest("worker-1", "sandbox-1", "factory", "10.0.0.7", listOf("model-key"), expiresAt),
        )
        Mockito.`when`(secrets.read("factory", "model-key")).thenReturn(value)
        Mockito.`when`(grants.isGranted("worker-1", "model-key")).thenReturn(true)
    }

    private fun refusal(name: String = "model-key"): String {
        val refused = assertThrows(Refused::class.java) { credentials.read("worker-1", name) }
        return refused.message.orEmpty()
    }

    private fun use(result: CredentialUseResult, name: String = "model-key"): CredentialUse =
        CredentialUse("worker-1", name, now, result)

    @Test
    fun `a read gives the value of a secret that the binding names`() {
        bind()

        assertEquals(value, credentials.read("worker-1", "model-key"))
    }

    @Test
    fun `a read after the expiry is refused`() {
        bind(expiresAt = now)

        assertTrue(refusal().startsWith("binding expired: "))
        assertEquals(listOf(use(CredentialUseResult.EXPIRED)), uses)
        Mockito.verifyNoInteractions(secrets)
    }

    @Test
    fun `a read after an unbind is refused`() {
        bind()
        credentials.read("worker-1", "model-key")
        Mockito.`when`(bindings.find("worker-1")).thenReturn(null)

        assertTrue(refusal().startsWith("no binding: "))
        assertEquals(listOf(use(CredentialUseResult.READ), use(CredentialUseResult.NO_BINDING)), uses)
        Mockito.verify(secrets, Mockito.times(1)).read("factory", "model-key")
    }

    @Test
    fun `a read of a bound name with no grant is refused`() {
        bind()
        Mockito.`when`(grants.isGranted("worker-1", "model-key")).thenReturn(false)

        assertTrue(refusal().startsWith("no grant: "))
        assertEquals(listOf(use(CredentialUseResult.NOT_GRANTED)), uses)
        Mockito.verifyNoInteractions(secrets)
    }

    @Test
    fun `a read after a revoke is refused`() {
        bind()
        Mockito.`when`(grants.isRevoked("worker-1", "model-key")).thenReturn(true)

        assertTrue(refusal().startsWith("revoked: "))
        assertEquals(listOf(use(CredentialUseResult.REVOKED)), uses)
        Mockito.verifyNoInteractions(secrets)
    }

    @Test
    fun `a read of a name that the binding does not hold is refused`() {
        bind()

        assertTrue(refusal("git-token").startsWith("not bound: "))
        assertEquals(listOf(use(CredentialUseResult.NOT_BOUND, "git-token")), uses)
        Mockito.verifyNoInteractions(secrets)
    }

    @Test
    fun `a read of a secret that the store does not hold is refused`() {
        bind()
        Mockito.`when`(secrets.read("factory", "model-key")).thenReturn(null)

        assertTrue(refusal().startsWith("no secret: "))
        assertEquals(listOf(use(CredentialUseResult.NO_SECRET)), uses)
    }

    @Test
    fun `a read that fails in the store records one use and fails`() {
        bind()
        Mockito.`when`(secrets.read("factory", "model-key")).thenThrow(IllegalStateException("the store is down"))

        assertThrows(IllegalStateException::class.java) { credentials.read("worker-1", "model-key") }

        assertEquals(listOf(use(CredentialUseResult.FAILED)), uses)
    }

    @Test
    fun `each read and each refusal records one use with no value`() {
        bind()

        credentials.read("worker-1", "model-key")
        refusal("git-token")

        assertEquals(
            listOf(use(CredentialUseResult.READ), use(CredentialUseResult.NOT_BOUND, "git-token")),
            uses,
        )
        assertTrue(uses.none { value in it.toString() })
    }
}
